package com.gennext.gnspider.pms;

import java.time.LocalDate;
import java.time.Month;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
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
 * The employee's own appraisal, stored in the old portal's tables so existing entries carry over:
 * project_evaluations (one row per employee per month, matched by name), goal_settings (matched by name and cycle label),
 * performance_ratings (self ratings) and pmstable (one summary row per employee per cycle).
 */
@Service
public class PmsService {
    static final List<String> COMPETENCIES = List.of("technical_skills", "problem_solving", "communication_skills", "adaptability", "teamwork",
            "time_management", "customer_centric", "quality_attention", "continuous_learning", "goal_orientation");
    static final List<String> TIMELINES = List.of("2 Months", "4 Months", "6 Months", "8 Months", "10 Months", "12 Months");
    private static final Set<String> LOCKED = Set.of("Reviewed by Manager", "PMS Done");
    private static final DateTimeFormatter MONTH_LABEL = DateTimeFormatter.ofPattern("MMM-yy", Locale.ENGLISH);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final JdbcTemplate jdbc;
    private final PmsAi ai;

    public PmsService(JdbcTemplate jdbc, PmsAi ai) {
        this.jdbc = jdbc;
        this.ai = ai;
    }

    /** An appraisal cycle: e.g. November 2025 covers Nov-24 to Oct-25. */
    record Cycle(Month month, int year) {
        String monthName() { return month.getDisplayName(TextStyle.FULL, Locale.ENGLISH); }
        String label() { return monthName() + "-" + year; }
        List<String> months() {
            YearMonth start = YearMonth.of(year - 1, month);
            List<String> list = new ArrayList<>();
            for (int i = 0; i < 12; i++) list.add(start.plusMonths(i).format(MONTH_LABEL));
            return list;
        }
        String period() {
            YearMonth start = YearMonth.of(year - 1, month);
            DateTimeFormatter f = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);
            return start.format(f) + " – " + start.plusMonths(11).format(f);
        }
    }

    /* ============================ Reading ============================ */

    public Map<String, Object> overview(Authentication auth, String cycleMonth, Integer year) {
        return overviewOf(auth.getName(), cycleMonth, year);
    }

    /** The appraisal of one employee; also used by the manager's team view. */
    Map<String, Object> overviewOf(String employeeId, String cycleMonth, Integer year) {
        Map<String, Object> me = profile(employeeId);
        Cycle cycle = cycle(me, cycleMonth, year);
        String name = text(me.get("name"));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("profile", me);
        result.put("aiConfigured", ai.configured());
        result.put("cycle", Map.of("month", cycle.monthName(), "year", cycle.year(), "label", cycle.label(), "period", cycle.period(), "months", cycle.months()));
        result.put("years", List.of(cycle.year() - 2, cycle.year() - 1, cycle.year(), cycle.year() + 1));
        result.put("timelines", TIMELINES);
        result.put("competencies", COMPETENCIES);

        Map<String, Object> evaluations = new LinkedHashMap<>();
        for (String month : cycle.months()) evaluations.put(month, List.of());
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT id, month, project1_name, project1_customer, project1_achievements, project1_billing,
                       project2_name, project2_customer, project2_achievements, project2_billing,
                       project3_name, project3_customer, project3_achievements, project3_billing, status
                FROM project_evaluations WHERE LOWER(TRIM(employee_name)) = LOWER(TRIM(?)) ORDER BY id
                """, name)) {
            String month = text(row.get("month"));
            if (!evaluations.containsKey(month)) continue;
            List<Map<String, Object>> projects = new ArrayList<>();
            for (int i = 1; i <= 3; i++) {
                String project = text(row.get("project" + i + "_name"));
                String achievements = text(row.get("project" + i + "_achievements"));
                if (project.isBlank() && achievements.isBlank()) continue;
                projects.add(Map.of("projectName", project, "customerName", text(row.get("project" + i + "_customer")),
                        "achievements", achievements, "billing", text(row.get("project" + i + "_billing"))));
            }
            evaluations.put(month, projects);
        }
        result.put("evaluations", evaluations);

        Map<String, Object> goals = goals(name, cycle);
        result.put("goals", goals == null ? emptyGoals() : goals);

        Map<String, Object> rating = rating(employeeId, cycle);
        result.put("rating", rating);

        Map<String, Object> summary = summary(employeeId, cycle);
        long monthsDone = evaluations.values().stream().filter(v -> !((List<?>) v).isEmpty()).count();
        long goalsDone = goals == null ? 0 : countFilledGoals(goals);
        long ratingsDone = rating == null ? 0 : ((Map<?, ?>) rating.get("ratings")).values().stream().filter(v -> v != null && ((Number) v).intValue() > 0).count();
        boolean reviewDone = rating != null && !text(rating.get("selfReview")).isBlank();
        String stage = summary != null ? text(summary.get("stage")) : (monthsDone + goalsDone + ratingsDone > 0 ? "Draft" : "Not started");
        result.put("status", Map.of("stage", stage, "editable", !LOCKED.contains(stage),
                "monthsDone", monthsDone, "goalsDone", goalsDone, "ratingsDone", ratingsDone, "reviewDone", reviewDone,
                "finalRating", summary == null || summary.get("rating") == null ? "" : summary.get("rating")));
        return result;
    }

    /* ============================ Saving ============================ */

    @Transactional
    public Map<String, Object> saveMonth(Authentication auth, String cycleMonth, Integer year, Map<String, Object> body) {
        Map<String, Object> me = profile(auth.getName());
        Cycle cycle = cycle(me, cycleMonth, year);
        requireEditable(auth, cycle);
        String month = required(body, "month");
        if (!cycle.months().contains(month)) throw bad("That month is not part of the " + cycle.label() + " cycle.");
        List<Map<String, Object>> projects = list(body.get("projects"));
        if (projects.size() > 3) throw bad("Add at most 3 projects per month.");
        Object[] values = new Object[12];
        for (int i = 0; i < 3; i++) {
            Map<String, Object> p = i < projects.size() ? projects.get(i) : Map.of();
            values[i * 4] = limit(text(p.get("projectName")).trim(), 255);
            values[i * 4 + 1] = limit(text(p.get("customerName")).trim(), 255);
            values[i * 4 + 2] = text(p.get("achievements")).trim();
            String billing = text(p.get("billing"));
            values[i * 4 + 3] = "Yes".equalsIgnoreCase(billing) ? "Yes" : "No"; // column is enum('Yes','No') NOT NULL
            if (!text(values[i * 4]).isBlank() && text(values[i * 4 + 2]).isBlank()) throw bad("Add the achievements for " + values[i * 4] + ".");
        }
        String name = text(me.get("name"));
        Long id = jdbc.query("SELECT id FROM project_evaluations WHERE LOWER(TRIM(employee_name)) = LOWER(TRIM(?)) AND month = ? ORDER BY id LIMIT 1",
                rs -> rs.next() ? rs.getLong(1) : null, name, month);
        if (id == null) {
            Object[] args = new Object[14];
            args[0] = name;
            args[1] = month;
            System.arraycopy(values, 0, args, 2, 12);
            insertWithId("project_evaluations", """
                    INSERT INTO project_evaluations (id, employee_name, month, project1_name, project1_customer, project1_achievements, project1_billing,
                        project2_name, project2_customer, project2_achievements, project2_billing, project3_name, project3_customer, project3_achievements, project3_billing, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')
                    """, args);
        } else {
            Object[] args = new Object[13];
            System.arraycopy(values, 0, args, 0, 12);
            args[12] = id;
            jdbc.update("""
                    UPDATE project_evaluations SET project1_name = ?, project1_customer = ?, project1_achievements = ?, project1_billing = ?,
                        project2_name = ?, project2_customer = ?, project2_achievements = ?, project2_billing = ?,
                        project3_name = ?, project3_customer = ?, project3_achievements = ?, project3_billing = ?, status = 'draft'
                    WHERE id = ?
                    """, args);
        }
        return overview(auth, cycleMonth, year);
    }

    @Transactional
    public Map<String, Object> saveGoals(Authentication auth, String cycleMonth, Integer year, Map<String, Object> body) {
        Map<String, Object> me = profile(auth.getName());
        Cycle cycle = cycle(me, cycleMonth, year);
        requireEditable(auth, cycle);
        List<Map<String, Object>> personal = list(body.get("personal"));
        List<Map<String, Object>> organization = list(body.get("organization"));
        Object[] values = new Object[12];
        for (int i = 0; i < 3; i++) {
            Map<String, Object> p = i < personal.size() ? personal.get(i) : Map.of();
            Map<String, Object> o = i < organization.size() ? organization.get(i) : Map.of();
            values[i * 2] = text(p.get("description")).trim();
            values[i * 2 + 1] = timeline(p.get("timeline"));
            values[6 + i * 2] = text(o.get("description")).trim();
            values[6 + i * 2 + 1] = timeline(o.get("timeline"));
        }
        String name = text(me.get("name"));
        Map<String, Object> existing = goals(name, cycle);
        if (existing == null) {
            Object[] args = new Object[14];
            args[0] = name;
            System.arraycopy(values, 0, args, 1, 12);
            args[13] = cycle.label();
            jdbc.update("""
                    INSERT INTO goal_settings (username, personal_goal_description_1, personal_goal_duration_1, personal_goal_description_2, personal_goal_duration_2,
                        personal_goal_description_3, personal_goal_duration_3, organization_goal_description_1, organization_goal_duration_1,
                        organization_goal_description_2, organization_goal_duration_2, organization_goal_description_3, organization_goal_duration_3,
                        gs_cycle_year, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NOW())
                    """, args);
        } else {
            Object[] args = new Object[13];
            System.arraycopy(values, 0, args, 0, 12);
            args[12] = existing.get("id");
            jdbc.update("""
                    UPDATE goal_settings SET personal_goal_description_1 = ?, personal_goal_duration_1 = ?, personal_goal_description_2 = ?, personal_goal_duration_2 = ?,
                        personal_goal_description_3 = ?, personal_goal_duration_3 = ?, organization_goal_description_1 = ?, organization_goal_duration_1 = ?,
                        organization_goal_description_2 = ?, organization_goal_duration_2 = ?, organization_goal_description_3 = ?, organization_goal_duration_3 = ?,
                        status = 'draft'
                    WHERE id = ?
                    """, args);
        }
        return overview(auth, cycleMonth, year);
    }

    @Transactional
    public Map<String, Object> saveRating(Authentication auth, String cycleMonth, Integer year, Map<String, Object> body) {
        Map<String, Object> me = profile(auth.getName());
        Cycle cycle = cycle(me, cycleMonth, year);
        requireEditable(auth, cycle);
        Map<String, Object> given = body.get("ratings") instanceof Map<?, ?> m ? castMap(m) : Map.of();
        Object[] scores = new Object[COMPETENCIES.size()];
        double sum = 0;
        int count = 0;
        for (int i = 0; i < COMPETENCIES.size(); i++) {
            Object value = given.get(COMPETENCIES.get(i));
            int score = value == null || text(value).isBlank() ? 0 : Integer.parseInt(text(value));
            if (score < 0 || score > 10) throw bad("Ratings must be between 1 and 10.");
            scores[i] = score == 0 ? null : score;
            if (score > 0) { sum += score; count++; }
        }
        Double average = count == 0 ? null : Math.round(sum / count * 10) / 10.0;
        String review = text(body.get("selfReview")).trim();
        Long id = jdbc.query("SELECT id FROM performance_ratings WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ? ORDER BY id LIMIT 1",
                rs -> rs.next() ? rs.getLong(1) : null, auth.getName(), String.valueOf(cycle.year()), cycle.monthName());
        List<Object> args = new ArrayList<>(List.of(scores));
        if (id == null) {
            args.addAll(0, java.util.Arrays.asList(auth.getName(), text(me.get("name")), text(me.get("reportingManager")), String.valueOf(cycle.year()), cycle.monthName(), average, review));
            insertWithId("performance_ratings", """
                    INSERT INTO performance_ratings (id, employee_id, employee_name, reporting_manager, assessment_year, appraisal_cycle, self_rating, self_review,
                        technical_skills, problem_solving, communication_skills, adaptability, teamwork, time_management, customer_centric,
                        quality_attention, continuous_learning, goal_orientation, status, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NOW())
                    """, args.toArray());
        } else {
            args.addAll(0, java.util.Arrays.asList(average, review));
            args.add(id);
            jdbc.update("""
                    UPDATE performance_ratings SET self_rating = ?, self_review = ?, technical_skills = ?, problem_solving = ?, communication_skills = ?,
                        adaptability = ?, teamwork = ?, time_management = ?, customer_centric = ?, quality_attention = ?, continuous_learning = ?,
                        goal_orientation = ?, status = 'draft', updated_at = NOW()
                    WHERE id = ?
                    """, args.toArray());
        }
        return overview(auth, cycleMonth, year);
    }

    /** Sends the appraisal to the manager. It stays editable until the manager reviews it. */
    @Transactional
    public Map<String, Object> submit(Authentication auth, String cycleMonth, Integer year) {
        Map<String, Object> me = profile(auth.getName());
        Cycle cycle = cycle(me, cycleMonth, year);
        requireEditable(auth, cycle);
        Map<String, Object> view = overview(auth, cycleMonth, year);
        @SuppressWarnings("unchecked")
        Map<String, Object> status = (Map<String, Object>) view.get("status");
        List<String> missing = new ArrayList<>();
        if (((Number) status.get("monthsDone")).longValue() == 0) missing.add("at least one month of project evaluation");
        if (((Number) status.get("goalsDone")).longValue() < 6) missing.add("all 6 goals");
        if (((Number) status.get("ratingsDone")).longValue() < COMPETENCIES.size()) missing.add("all 10 self-ratings");
        if (!Boolean.TRUE.equals(status.get("reviewDone"))) missing.add("your self-review");
        if (!missing.isEmpty()) throw bad("Before submitting, please complete " + String.join(", ", missing) + ".");

        String name = text(me.get("name"));
        jdbc.update("UPDATE project_evaluations SET status = 'submitted' WHERE LOWER(TRIM(employee_name)) = LOWER(TRIM(?)) AND month IN ("
                + String.join(",", cycle.months().stream().map(m -> "?").toList()) + ")", concat(name, cycle.months()));
        @SuppressWarnings("unchecked")
        Map<String, Object> goals = (Map<String, Object>) view.get("goals");
        if (goals.get("id") != null) jdbc.update("UPDATE goal_settings SET status = 'final' WHERE id = ?", goals.get("id"));
        jdbc.update("UPDATE performance_ratings SET status = 'submitted', updated_at = NOW() WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ?",
                auth.getName(), String.valueOf(cycle.year()), cycle.monthName());
        @SuppressWarnings("unchecked")
        Map<String, Object> rating = (Map<String, Object>) view.get("rating");
        Object average = rating == null ? null : rating.get("selfRating");
        Long summaryId = jdbc.query("SELECT id FROM pmstable WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ? ORDER BY id LIMIT 1",
                rs -> rs.next() ? rs.getLong(1) : null, auth.getName(), String.valueOf(cycle.year()), cycle.monthName());
        if (summaryId == null) {
            insertWithId("pmstable", """
                    INSERT INTO pmstable (id, employee_name, employee_id, average_rating, assessment_year, appraisal_cycle, designation, pms_stage, manager_name, email, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'Submitted by Employee', ?, ?, NOW())
                    """, name, auth.getName(), average, String.valueOf(cycle.year()), cycle.monthName(), text(me.get("designation")),
                    text(me.get("reportingManager")), text(me.get("email")));
        } else {
            jdbc.update("UPDATE pmstable SET pms_stage = 'Submitted by Employee', average_rating = ?, manager_name = ? WHERE id = ?",
                    average, text(me.get("reportingManager")), summaryId);
        }
        return overview(auth, cycleMonth, year);
    }

    /* ============================ AI drafts (never saved by themselves) ============================ */

    public PmsAi.MonthDraft aiDraftMonth(Authentication auth, String month) {
        Map<String, Object> me = profile(auth.getName());
        YearMonth ym;
        try { ym = YearMonth.parse(month, MONTH_LABEL); } catch (RuntimeException e) { throw bad("Unknown month " + month + "."); }
        String key = ym.toString(); // yyyy-MM, as stored in daily_status_report.month
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT date, project, project_task, project_task_summry, activity_summary, work_hours, support_type
                FROM daily_status_report WHERE TRIM(employee_id) = TRIM(?) AND (month = ? OR date LIKE ?) ORDER BY project, date
                """, auth.getName(), key, key + "%");
        if (rows.isEmpty()) throw bad("You have no daily status reports for " + month + ", so there is nothing for the AI to draft from.");
        StringBuilder log = new StringBuilder();
        String lastProject = null;
        for (Map<String, Object> r : rows) {
            String project = text(r.get("project")).isBlank() ? "(no project)" : text(r.get("project"));
            if (!project.equals(lastProject)) { log.append("\n## Project: ").append(project).append('\n'); lastProject = project; }
            log.append("- ").append(text(r.get("date"))).append(" | ").append(text(r.get("project_task"))).append(" | ")
                    .append(firstNonBlank(text(r.get("project_task_summry")), text(r.get("activity_summary"))))
                    .append(text(r.get("work_hours")).isBlank() ? "" : " | " + text(r.get("work_hours")) + "h")
                    .append(text(r.get("support_type")).isBlank() ? "" : " | " + text(r.get("support_type"))).append('\n');
            if (log.length() > 60000) { log.append("(more entries left out)\n"); break; }
        }
        return run(() -> ai.draftMonth(text(me.get("name")), text(me.get("designation")), month, log.toString()));
    }

    public PmsAi.Polished aiPolish(Map<String, Object> body) {
        String text = required(body, "text");
        if (text.length() > 6000) throw bad("That text is too long to polish at once.");
        return run(() -> ai.polish(text(body.get("kind")), text));
    }

    public PmsAi.GoalPlan aiSuggestGoals(Authentication auth, String cycleMonth, Integer year) {
        Map<String, Object> view = overview(auth, cycleMonth, year);
        @SuppressWarnings("unchecked") Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        return run(() -> ai.suggestGoals(text(profile.get("name")), text(profile.get("designation")), evaluationsText(view), goalsText(view)));
    }

    public PmsAi.SelfReview aiSelfReview(Authentication auth, String cycleMonth, Integer year) {
        Map<String, Object> view = overview(auth, cycleMonth, year);
        @SuppressWarnings("unchecked") Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        @SuppressWarnings("unchecked") Map<String, Object> cycle = (Map<String, Object>) view.get("cycle");
        String evaluations = evaluationsText(view);
        if (evaluations.isBlank()) throw bad("Fill in some project evaluation months first; the AI writes the review from them.");
        return run(() -> ai.draftSelfReview(text(profile.get("name")), text(profile.get("designation")), text(cycle.get("label")), evaluations, goalsText(view), COMPETENCIES));
    }

    /* ============================ Helpers ============================ */

    Map<String, Object> profile(String employeeId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT u.name, u.email, u.designation, COALESCE(d.reporting_manager, '') AS reportingManager, COALESCE(d.appraisal_cycle, '') AS appraisalCycle
                FROM portal_users u LEFT JOIN employee_details d
                  ON CONVERT(TRIM(d.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = CONVERT(TRIM(u.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                WHERE TRIM(u.employee_id) = TRIM(?) ORDER BY d.id DESC LIMIT 1
                """, employeeId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee profile " + employeeId + " was not found.");
        Map<String, Object> me = new LinkedHashMap<>(rows.get(0));
        me.put("employeeId", employeeId);
        for (String key : List.of("name", "email", "designation", "reportingManager", "appraisalCycle")) me.put(key, text(me.get(key)).trim());
        return me;
    }

    static Cycle cycle(Map<String, Object> me, String cycleMonth, Integer year) {
        Month month = parseMonth(cycleMonth);
        if (month == null) month = parseMonth(text(me.get("appraisalCycle")));
        if (month == null) month = Month.NOVEMBER;
        LocalDate today = LocalDate.now(IST);
        int defaultYear = today.getMonthValue() >= month.getValue() ? today.getYear() : today.getYear() - 1;
        int y = year == null ? defaultYear : year;
        if (y < 2015 || y > today.getYear() + 1) throw bad("Choose a valid assessment year.");
        return new Cycle(month, y);
    }

    private static Month parseMonth(String value) {
        String v = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (v.isEmpty()) return null;
        for (Month m : Month.values()) if (m.name().startsWith(v.length() >= 3 ? v.substring(0, 3) : v) && v.length() >= 3) return m;
        return null;
    }

    /** Goals for the cycle: the row labelled "November-2025", else an older row labelled just "November". */
    private Map<String, Object> goals(String name, Cycle cycle) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT * FROM goal_settings WHERE LOWER(TRIM(username)) = LOWER(TRIM(?)) AND (gs_cycle_year = ? OR gs_cycle_year = ?)
                ORDER BY (gs_cycle_year = ?) DESC, id DESC LIMIT 1
                """, name, cycle.label(), cycle.monthName(), cycle.label());
        if (rows.isEmpty()) return null;
        Map<String, Object> row = rows.get(0);
        Map<String, Object> goals = new LinkedHashMap<>();
        goals.put("id", row.get("id"));
        goals.put("status", text(row.get("status")));
        List<Map<String, Object>> personal = new ArrayList<>();
        List<Map<String, Object>> organization = new ArrayList<>();
        for (int i = 1; i <= 3; i++) {
            personal.add(Map.of("description", text(row.get("personal_goal_description_" + i)), "timeline", text(row.get("personal_goal_duration_" + i))));
            organization.add(Map.of("description", text(row.get("organization_goal_description_" + i)), "timeline", text(row.get("organization_goal_duration_" + i))));
        }
        goals.put("personal", personal);
        goals.put("organization", organization);
        return goals;
    }

    private static Map<String, Object> emptyGoals() {
        List<Map<String, Object>> blank = List.of(Map.of("description", "", "timeline", ""), Map.of("description", "", "timeline", ""), Map.of("description", "", "timeline", ""));
        Map<String, Object> goals = new LinkedHashMap<>();
        goals.put("id", null);
        goals.put("status", "");
        goals.put("personal", blank);
        goals.put("organization", blank);
        return goals;
    }

    @SuppressWarnings("unchecked")
    private static long countFilledGoals(Map<String, Object> goals) {
        long n = 0;
        for (String key : List.of("personal", "organization")) {
            for (Map<String, Object> g : (List<Map<String, Object>>) goals.get(key)) if (!text(g.get("description")).isBlank()) n++;
        }
        return n;
    }

    Map<String, Object> rating(String employeeId, Cycle cycle) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM performance_ratings WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ? ORDER BY id LIMIT 1",
                employeeId, String.valueOf(cycle.year()), cycle.monthName());
        if (rows.isEmpty()) return null;
        Map<String, Object> row = rows.get(0);
        Map<String, Object> ratings = new LinkedHashMap<>();
        for (String c : COMPETENCIES) ratings.put(c, row.get(c) == null ? 0 : ((Number) row.get(c)).intValue());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ratings", ratings);
        result.put("selfRating", row.get("self_rating"));
        result.put("selfReview", text(row.get("self_review")));
        result.put("managerRating", row.get("manager_rating"));
        result.put("finalRating", row.get("final_rating"));
        result.put("feedback", text(row.get("feedback")));
        result.put("status", text(row.get("status")));
        return result;
    }

    Map<String, Object> summary(String employeeId, Cycle cycle) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT pms_stage AS stage, average_rating AS rating FROM pmstable
                WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC LIMIT 1
                """, employeeId, String.valueOf(cycle.year()), cycle.monthName());
        return rows.isEmpty() ? null : rows.get(0);
    }

    private void requireEditable(Authentication auth, Cycle cycle) {
        Map<String, Object> summary = summary(auth.getName(), cycle);
        if (summary != null && LOCKED.contains(text(summary.get("stage")))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your manager has already reviewed this appraisal, so it can no longer be changed.");
        }
    }

    @SuppressWarnings("unchecked")
    static String evaluationsText(Map<String, Object> view) {
        StringBuilder out = new StringBuilder();
        Map<String, Object> evaluations = (Map<String, Object>) view.get("evaluations");
        for (Map.Entry<String, Object> e : evaluations.entrySet()) {
            for (Map<String, Object> p : (List<Map<String, Object>>) e.getValue()) {
                out.append(e.getKey()).append(" | ").append(text(p.get("projectName"))).append(" (").append(text(p.get("customerName"))).append(", billing ")
                        .append(text(p.get("billing"))).append("): ").append(text(p.get("achievements")).replace('\n', ' ')).append('\n');
            }
        }
        return out.length() > 60000 ? out.substring(0, 60000) : out.toString();
    }

    @SuppressWarnings("unchecked")
    static String goalsText(Map<String, Object> view) {
        Map<String, Object> goals = (Map<String, Object>) view.get("goals");
        StringBuilder out = new StringBuilder();
        for (String key : List.of("personal", "organization")) {
            for (Map<String, Object> g : (List<Map<String, Object>>) goals.get(key)) {
                if (!text(g.get("description")).isBlank()) out.append(key).append(": ").append(text(g.get("description"))).append(" [").append(text(g.get("timeline"))).append("]\n");
            }
        }
        return out.toString();
    }

    static <T> T run(java.util.function.Supplier<T> task) {
        try {
            return task.get();
        } catch (IllegalStateException exception) {
            throw bad(exception.getMessage());
        } catch (com.anthropic.errors.RateLimitException exception) {
            throw bad("The AI is busy right now. Please try again in a minute.");
        } catch (com.anthropic.errors.AnthropicServiceException exception) {
            throw bad("The AI service returned an error. Please try again.");
        } catch (com.anthropic.errors.AnthropicException exception) {
            throw bad("Could not reach the AI service. Please try again.");
        }
    }

    /**
     * project_evaluations, performance_ratings and pmstable have an INT primary key without AUTO_INCREMENT (old portal schema),
     * so the next id is chosen here; a clash with a simultaneous insert is retried.
     */
    void insertWithId(String table, String sql, Object... args) {
        for (int attempt = 0; ; attempt++) {
            Long next = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) + 1 FROM " + table, Long.class);
            Object[] withId = new Object[args.length + 1];
            withId[0] = next;
            System.arraycopy(args, 0, withId, 1, args.length);
            try {
                jdbc.update(sql, withId);
                return;
            } catch (org.springframework.dao.DuplicateKeyException exception) {
                if (attempt >= 4) throw exception;
            }
        }
    }

    private static String timeline(Object value) {
        String v = text(value).trim();
        return v.isEmpty() || TIMELINES.contains(v) ? v : TIMELINES.stream().filter(t -> t.equalsIgnoreCase(v)).findFirst().orElse(v.length() > 40 ? v.substring(0, 40) : v);
    }

    private static Object[] concat(String first, List<String> rest) {
        List<Object> all = new ArrayList<>();
        all.add(first);
        all.addAll(rest);
        return all.toArray();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Object value) {
        if (!(value instanceof List<?> l)) return List.of();
        return l.stream().filter(Map.class::isInstance).map(v -> (Map<String, Object>) v).toList();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> m) {
        return (Map<String, Object>) m;
    }

    private static String firstNonBlank(String a, String b) {
        return a.isBlank() ? b : a;
    }

    private static String required(Map<String, Object> body, String key) {
        String value = text(body.get(key)).trim();
        if (value.isEmpty()) throw bad("Please fill in " + key + ".");
        return value;
    }

    static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static String limit(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }

    static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
