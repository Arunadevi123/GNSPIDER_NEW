package com.gennext.gnspider.pms;

import static com.gennext.gnspider.pms.PmsService.bad;
import static com.gennext.gnspider.pms.PmsService.text;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gennext.gnspider.attendance.AttendanceXlsx;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * The reporting manager's side of PMS. A manager sees only the people whose latest employee_details row names them as
 * reporting manager (matched by name, as the old portal did). Manager scores are 1-10, stored in performance_ratings.
 */
@Service
public class PmsTeamService {
    static final String SUBMITTED = "Submitted by Employee";
    static final String REVIEWED = "Reviewed by Manager";
    static final String DONE = "PMS Done";
    private static final Set<String> REVIEWABLE = Set.of(SUBMITTED, REVIEWED);

    private final JdbcTemplate jdbc;
    private final PmsService pms;
    private final PmsAi ai;
    private final ObjectMapper json;

    public PmsTeamService(JdbcTemplate jdbc, PmsService pms, PmsAi ai, ObjectMapper json) {
        this.jdbc = jdbc;
        this.pms = pms;
        this.ai = ai;
        this.json = json;
    }

    /* ============================ Team list ============================ */

    public Map<String, Object> team(Authentication auth, String cycleMonth, Integer year) {
        Map<String, Object> me = pms.profile(auth.getName());
        PmsService.Cycle cycle = PmsService.cycle(me, cycleMonth, year);
        List<Map<String, Object>> members = members(auth.getName(), text(me.get("name")));
        List<Map<String, Object>> rows = rows(members, cycle);
        Map<String, Integer> counts = new LinkedHashMap<>(Map.of("pending", 0, "reviewed", 0, "done", 0, "notSubmitted", 0));
        for (Map<String, Object> row : rows) {
            counts.merge(switch (text(row.get("stage"))) { case SUBMITTED -> "pending"; case REVIEWED -> "reviewed"; case DONE -> "done"; default -> "notSubmitted"; }, 1, Integer::sum);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("manager", Map.of("name", text(me.get("name")), "employeeId", auth.getName()));
        result.put("aiConfigured", ai.configured());
        result.put("cycle", Map.of("month", cycle.monthName(), "year", cycle.year(), "label", cycle.label(), "period", cycle.period()));
        result.put("years", List.of(cycle.year() - 2, cycle.year() - 1, cycle.year(), cycle.year() + 1));
        result.put("counts", counts);
        result.put("members", rows);
        return result;
    }

    /* ============================ One team member ============================ */

    public Map<String, Object> member(Authentication auth, String employeeId, String cycleMonth, Integer year) {
        PmsService.Cycle cycle = requireMember(auth, employeeId, cycleMonth, year);
        Map<String, Object> view = new LinkedHashMap<>(pms.overviewOf(employeeId, cycle.monthName(), cycle.year()));
        Map<String, Object> review = reviewOf(employeeId, cycle);
        view.put("review", review);
        return view;
    }

    @Transactional
    public Map<String, Object> saveReview(Authentication auth, String employeeId, String cycleMonth, Integer year, Map<String, Object> body) {
        PmsService.Cycle cycle = requireMember(auth, employeeId, cycleMonth, year);
        String yearText = String.valueOf(cycle.year());
        String stage = jdbc.query("""
                SELECT pms_stage FROM pmstable WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC LIMIT 1
                """, rs -> rs.next() ? rs.getString(1) : null, employeeId, yearText, cycle.monthName());
        if (stage == null || !REVIEWABLE.contains(stage)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, DONE.equals(stage)
                    ? "This appraisal is already closed (PMS Done)." : "This employee has not submitted the appraisal yet.");
        }
        boolean submit = Boolean.TRUE.equals(body.get("submit"));
        Map<String, Integer> scores = new LinkedHashMap<>();
        Map<String, Object> given = body.get("scores") instanceof Map<?, ?> m ? castMap(m) : Map.of();
        double sum = 0;
        for (String c : PmsService.COMPETENCIES) {
            String raw = text(given.get(c)).trim();
            int score = raw.isEmpty() ? 0 : (int) Math.round(Double.parseDouble(raw));
            if (score < 0 || score > 10) throw bad("Manager ratings must be between 1 and 10.");
            if (score > 0) { scores.put(c, score); sum += score; }
        }
        String summary = text(body.get("summary")).trim();
        String designationChange = yesNo(body.get("designationChange"));
        String levelChange = yesNo(body.get("levelChange"));
        if (submit) {
            List<String> missing = new ArrayList<>();
            if (scores.size() < PmsService.COMPETENCIES.size()) missing.add("a rating for every competency");
            if (summary.isBlank()) missing.add("the manager summary");
            if (designationChange.isBlank()) missing.add("the designation change decision");
            if (!missing.isEmpty()) throw bad("Before submitting to HR, please add " + String.join(", ", missing) + ".");
        }
        Double average = scores.isEmpty() ? null : Math.round(sum / scores.size() * 10) / 10.0;
        int updated = jdbc.update("""
                UPDATE performance_ratings SET manager_scores = ?, manager_rating = ?, feedback = ?, reviewed_by = ?, reviewed_at = NOW(), updated_at = NOW()
                WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ?
                """, write(scores), average, summary, auth.getName(), employeeId, yearText, cycle.monthName());
        if (updated == 0) throw bad("This employee's self-assessment was not found for the " + cycle.label() + " cycle.");
        jdbc.update("""
                UPDATE pmstable SET designation_change = ?, level_change = ?, pms_stage = ?
                WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)
                """, designationChange, levelChange, submit ? REVIEWED : stage, employeeId, yearText, cycle.monthName());
        return member(auth, employeeId, cycle.monthName(), cycle.year());
    }

    /* ============================ AI for the manager ============================ */

    @SuppressWarnings("unchecked")
    public PmsAi.ManagerBrief aiBrief(Authentication auth, String employeeId, String cycleMonth, Integer year) {
        PmsService.Cycle cycle = requireMember(auth, employeeId, cycleMonth, year);
        Map<String, Object> view = pms.overviewOf(employeeId, cycle.monthName(), cycle.year());
        Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        Map<String, Object> rating = (Map<String, Object>) view.get("rating");
        String evaluations = PmsService.evaluationsText(view);
        if (evaluations.isBlank() && rating == null) throw bad("There is nothing to analyse yet: this employee has no project evaluation or self-assessment for this cycle.");
        String selfRatings = rating == null ? "" : String.valueOf(rating.get("ratings"));
        String selfReview = rating == null ? "" : text(rating.get("selfReview"));
        return PmsService.run(() -> ai.managerBrief(text(profile.get("name")), text(profile.get("designation")), cycle.label(), evaluations,
                PmsService.goalsText(view), selfRatings, selfReview, PmsService.COMPETENCIES));
    }

    @SuppressWarnings("unchecked")
    public PmsAi.ManagerSummary aiSummary(Authentication auth, String employeeId, String cycleMonth, Integer year, Map<String, Object> body) {
        PmsService.Cycle cycle = requireMember(auth, employeeId, cycleMonth, year);
        Map<String, Object> view = pms.overviewOf(employeeId, cycle.monthName(), cycle.year());
        Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        String scores = body.get("scores") instanceof Map<?, ?> m ? String.valueOf(m) : "";
        return PmsService.run(() -> ai.managerSummary(text(profile.get("name")), text(profile.get("designation")), cycle.label(),
                PmsService.evaluationsText(view), PmsService.goalsText(view), scores, text(body.get("notes")), yesNo(body.get("designationChange"))));
    }

    /* ============================ Excel ============================ */

    @SuppressWarnings("unchecked")
    public byte[] export(Authentication auth, String cycleMonth, Integer year) {
        Map<String, Object> team = team(auth, cycleMonth, year);
        List<List<Object>> rows = new ArrayList<>();
        for (Map<String, Object> m : (List<Map<String, Object>>) team.get("members")) {
            rows.add(List.of(text(m.get("employeeId")), text(m.get("name")), text(m.get("designation")), m.get("monthsDone"), m.get("goalsDone"),
                    m.get("selfRating") == null ? "" : m.get("selfRating"), m.get("managerRating") == null ? "" : m.get("managerRating"),
                    text(m.get("designationChange")), text(m.get("stage"))));
        }
        return AttendanceXlsx.build(List.of(new AttendanceXlsx.Sheet("Team PMS", List.of("Employee ID", "Name", "Designation", "PE months",
                "Goals set", "Self rating", "Manager rating", "Designation change", "PMS status"), rows, List.of(14, 26, 24, 11, 10, 11, 14, 18, 22))));
    }

    /** One summary row per employee for a cycle: progress, ratings and stage ("Not initiated" when HR has not opened it). */
    List<Map<String, Object>> rows(List<Map<String, Object>> members, PmsService.Cycle cycle) {
        if (members.isEmpty()) return List.of();
        List<String> months = cycle.months();
        String yearText = String.valueOf(cycle.year());
        Map<String, Long> peCounts = new HashMap<>();
        jdbc.query("SELECT LOWER(TRIM(employee_name)) n, COUNT(*) c FROM project_evaluations WHERE month IN (" + marks(months.size()) + ")"
                + " AND (TRIM(project1_name) <> '' OR TRIM(project1_achievements) <> '') GROUP BY LOWER(TRIM(employee_name))",
                rs -> { peCounts.put(rs.getString(1), rs.getLong(2)); }, months.toArray());
        Map<String, Integer> goalCounts = new HashMap<>();
        Map<String, Boolean> exactLabel = new HashMap<>();
        jdbc.query("""
                SELECT LOWER(TRIM(username)) n, gs_cycle_year, personal_goal_description_1, personal_goal_description_2, personal_goal_description_3,
                       organization_goal_description_1, organization_goal_description_2, organization_goal_description_3
                FROM goal_settings WHERE gs_cycle_year = ? OR gs_cycle_year = ? ORDER BY id
                """, rs -> {
            String name = rs.getString(1);
            boolean exact = cycle.label().equals(rs.getString(2));
            if (Boolean.TRUE.equals(exactLabel.get(name)) && !exact) return;
            int filled = 0;
            for (int i = 3; i <= 8; i++) if (!text(rs.getString(i)).isBlank()) filled++;
            goalCounts.put(name, filled);
            exactLabel.put(name, exact);
        }, cycle.label(), cycle.monthName());
        Map<String, Map<String, Object>> ratings = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("""
                SELECT employee_id, self_rating, manager_rating, final_rating, feedback FROM performance_ratings
                WHERE assessment_year = ? AND appraisal_cycle = ? AND employee_id IS NOT NULL ORDER BY id
                """, yearText, cycle.monthName())) ratings.putIfAbsent(text(r.get("employee_id")).trim(), r);
        Map<String, Map<String, Object>> summaries = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("""
                SELECT TRIM(employee_id) employee_id, pms_stage, designation_change, level_change, salary_revision_date FROM pmstable
                WHERE assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC
                """, yearText, cycle.monthName())) summaries.putIfAbsent(text(r.get("employee_id")), r);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> m : members) {
            String id = text(m.get("employeeId"));
            String key = text(m.get("name")).trim().toLowerCase(Locale.ROOT);
            Map<String, Object> rating = ratings.getOrDefault(id, Map.of());
            Map<String, Object> summary = summaries.getOrDefault(id, Map.of());
            String stage = text(summary.get("pms_stage"));
            Map<String, Object> row = new LinkedHashMap<>(m);
            row.put("monthsDone", peCounts.getOrDefault(key, 0L));
            row.put("goalsDone", goalCounts.getOrDefault(key, 0));
            row.put("selfRating", rating.get("self_rating"));
            row.put("managerRating", rating.get("manager_rating"));
            row.put("finalRating", rating.get("final_rating"));
            row.put("hasSummary", !text(rating.get("feedback")).isBlank());
            row.put("managerSummary", text(rating.get("feedback")));
            row.put("designationChange", text(summary.get("designation_change")));
            row.put("levelChange", text(summary.get("level_change")));
            row.put("salaryRevisionDate", summary.get("salary_revision_date") == null ? "" : String.valueOf(summary.get("salary_revision_date")));
            row.put("stage", stage.isBlank() ? "Not initiated" : stage);
            rows.add(row);
        }
        return rows;
    }

    /** The manager's review of an employee for a cycle (scores, summary, decisions, stage). */
    Map<String, Object> reviewOf(String employeeId, PmsService.Cycle cycle) {
        Map<String, Object> rating = jdbc.queryForList("""
                SELECT manager_scores, manager_rating, final_rating, feedback, reviewed_by, reviewed_at FROM performance_ratings
                WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ? ORDER BY id LIMIT 1
                """, employeeId, String.valueOf(cycle.year()), cycle.monthName()).stream().findFirst().orElse(Map.of());
        Map<String, Object> summary = jdbc.queryForList("""
                SELECT pms_stage, designation_change, level_change, salary_revision_date, start_date, end_date FROM pmstable
                WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC LIMIT 1
                """, employeeId, String.valueOf(cycle.year()), cycle.monthName()).stream().findFirst().orElse(Map.of());
        String stage = text(summary.get("pms_stage"));
        Map<String, Object> review = new LinkedHashMap<>();
        review.put("scores", scores(text(rating.get("manager_scores"))));
        review.put("managerRating", rating.get("manager_rating"));
        review.put("finalRating", rating.get("final_rating"));
        review.put("summary", text(rating.get("feedback")));
        review.put("designationChange", text(summary.get("designation_change")));
        review.put("levelChange", text(summary.get("level_change")));
        review.put("salaryRevisionDate", summary.get("salary_revision_date") == null ? "" : String.valueOf(summary.get("salary_revision_date")));
        review.put("reviewedAt", rating.get("reviewed_at") == null ? "" : String.valueOf(rating.get("reviewed_at")));
        review.put("stage", stage.isBlank() ? "Not initiated" : stage);
        review.put("editable", REVIEWABLE.contains(stage));
        return review;
    }

    /* ============================ Helpers ============================ */

    /** Direct reports: employees whose latest employee_details row names this manager. */
    private List<Map<String, Object>> members(String managerId, String managerName) {
        if (managerName.isBlank()) return List.of();
        return jdbc.queryForList("""
                SELECT TRIM(u.employee_id) AS employeeId, u.name AS name, COALESCE(u.designation, '') AS designation
                FROM employee_details d
                JOIN portal_users u
                  ON CONVERT(TRIM(d.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = CONVERT(TRIM(u.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                WHERE d.id = (SELECT MAX(d2.id) FROM employee_details d2 WHERE d2.employee_id = d.employee_id)
                  AND LOWER(TRIM(CONVERT(d.reporting_manager USING utf8mb4))) COLLATE utf8mb4_0900_ai_ci = LOWER(TRIM(?)) COLLATE utf8mb4_0900_ai_ci
                  AND TRIM(u.employee_id) <> TRIM(?)
                ORDER BY u.name
                """, managerName, managerId);
    }

    private PmsService.Cycle requireMember(Authentication auth, String employeeId, String cycleMonth, Integer year) {
        Map<String, Object> me = pms.profile(auth.getName());
        boolean mine = members(auth.getName(), text(me.get("name"))).stream().anyMatch(m -> text(m.get("employeeId")).equalsIgnoreCase(employeeId.trim()));
        if (!mine) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This employee does not report to you.");
        return PmsService.cycle(me, cycleMonth, year);
    }

    Map<String, Integer> scores(String raw) {
        if (raw.isBlank()) return Map.of();
        try { return json.readValue(raw, new TypeReference<Map<String, Integer>>() {}); } catch (Exception e) { return Map.of(); }
    }

    private String write(Map<String, Integer> scores) {
        try { return json.writeValueAsString(scores); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    static String yesNo(Object value) {
        String v = text(value).trim();
        return "yes".equalsIgnoreCase(v) ? "Yes" : "no".equalsIgnoreCase(v) ? "No" : "";
    }

    private static String marks(int n) {
        return String.join(",", java.util.Collections.nCopies(n, "?"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> m) {
        return (Map<String, Object>) m;
    }
}
