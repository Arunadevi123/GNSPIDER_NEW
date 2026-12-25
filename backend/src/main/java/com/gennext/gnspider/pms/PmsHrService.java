package com.gennext.gnspider.pms;

import static com.gennext.gnspider.pms.PmsService.bad;
import static com.gennext.gnspider.pms.PmsService.text;
import static com.gennext.gnspider.pms.PmsTeamService.DONE;
import static com.gennext.gnspider.pms.PmsTeamService.REVIEWED;
import static com.gennext.gnspider.pms.PmsTeamService.SUBMITTED;

import com.gennext.gnspider.attendance.AttendanceXlsx;
import com.gennext.gnspider.recruitment.RecruitmentMailer;
import java.time.Period;
import java.time.ZoneId;
import org.springframework.beans.factory.annotation.Value;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** HR and Admin side of PMS: every employee's progress, opening a cycle, final rating and closing (PMS Done), reports and AI calibration. */
@Service
public class PmsHrService {
    static final String INITIATED = "Initiated by HR";
    static final List<String> STAGE_ORDER = List.of("Not initiated", INITIATED, SUBMITTED, REVIEWED, DONE);

    private final JdbcTemplate jdbc;
    private final PmsService pms;
    private final PmsTeamService team;
    private final PmsAi ai;
    private final RecruitmentMailer mailer;
    private final String portalUrl;

    public PmsHrService(JdbcTemplate jdbc, PmsService pms, PmsTeamService team, PmsAi ai, RecruitmentMailer mailer,
            @Value("${pms.portal-url:https://gnspider.com/gnspider2.com/performance}") String portalUrl) {
        this.jdbc = jdbc;
        this.pms = pms;
        this.team = team;
        this.ai = ai;
        this.mailer = mailer;
        this.portalUrl = portalUrl;
    }

    private static PmsService.Cycle cycle(String cycleMonth, Integer year) {
        return PmsService.cycle(Map.of(), cycleMonth, year);
    }

    /* ============================ Overview ============================ */

    public Map<String, Object> overview(String cycleMonth, Integer year) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        List<Map<String, Object>> rows = team.rows(employees(), cycle);
        Map<String, Integer> stages = new LinkedHashMap<>();
        STAGE_ORDER.forEach(s -> stages.put(s, 0));
        Map<String, Map<String, Object>> managers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        int[] buckets = new int[5]; // final (or manager) rating: 1-2, 3-4, 5-6, 7-8, 9-10
        for (Map<String, Object> r : rows) {
            String stage = text(r.get("stage"));
            stages.merge(STAGE_ORDER.contains(stage) ? stage : "Not initiated", 1, Integer::sum);
            String manager = text(r.get("managerName")).isBlank() ? "No manager set" : text(r.get("managerName"));
            Map<String, Object> m = managers.computeIfAbsent(manager, k -> new LinkedHashMap<>(Map.of("manager", k, "total", 0, "submitted", 0, "reviewed", 0, "done", 0)));
            m.merge("total", 1, (a, b) -> (Integer) a + (Integer) b);
            if (SUBMITTED.equals(stage)) m.merge("submitted", 1, (a, b) -> (Integer) a + (Integer) b);
            if (REVIEWED.equals(stage)) m.merge("reviewed", 1, (a, b) -> (Integer) a + (Integer) b);
            if (DONE.equals(stage)) m.merge("done", 1, (a, b) -> (Integer) a + (Integer) b);
            Object score = r.get("finalRating") != null ? r.get("finalRating") : r.get("managerRating");
            if (score instanceof Number n && n.doubleValue() > 0) buckets[Math.min(4, (int) Math.ceil(n.doubleValue() / 2) - 1)]++;
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("aiConfigured", ai.configured());
        result.put("senders", mailer.senders());
        result.put("cycle", Map.of("month", cycle.monthName(), "year", cycle.year(), "label", cycle.label(), "period", cycle.period()));
        result.put("years", List.of(cycle.year() - 2, cycle.year() - 1, cycle.year(), cycle.year() + 1));
        result.put("stages", stages);
        result.put("managers", managers.values());
        result.put("distribution", List.of(
                Map.of("band", "1–2", "count", buckets[0]), Map.of("band", "3–4", "count", buckets[1]), Map.of("band", "5–6", "count", buckets[2]),
                Map.of("band", "7–8", "count", buckets[3]), Map.of("band", "9–10", "count", buckets[4])));
        result.put("members", rows);
        return result;
    }

    /* ============================ Open a cycle ============================ */

    @Transactional
    public Map<String, Object> initiate(String cycleMonth, Integer year, Map<String, Object> body) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        LocalDate start = date(body.get("startDate"), "start date");
        LocalDate end = date(body.get("endDate"), "end date");
        if (end.isBefore(start)) throw bad("The end date must be after the start date.");
        Set<String> wanted = new HashSet<>();
        if (body.get("employeeIds") instanceof Collection<?> ids) ids.forEach(id -> wanted.add(text(id).trim().toUpperCase()));
        boolean all = Boolean.TRUE.equals(body.get("all"));
        if (!all && wanted.isEmpty()) throw bad("Choose the employees to start the appraisal for.");
        Set<String> existing = new HashSet<>(jdbc.queryForList("""
                SELECT UPPER(TRIM(employee_id)) FROM pmstable WHERE assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)
                """, String.class, String.valueOf(cycle.year()), cycle.monthName()));
        int created = 0;
        for (Map<String, Object> e : employees()) {
            String id = text(e.get("employeeId")).trim();
            if (!all && !wanted.contains(id.toUpperCase())) continue;
            if (existing.contains(id.toUpperCase())) {
                jdbc.update("UPDATE pmstable SET start_date = ?, end_date = ? WHERE TRIM(employee_id) = ? AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)",
                        start, end, id, String.valueOf(cycle.year()), cycle.monthName());
                continue;
            }
            pms.insertWithId("pmstable", """
                    INSERT INTO pmstable (id, employee_name, employee_id, assessment_year, appraisal_cycle, designation, pms_stage, start_date, end_date, manager_name, email, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                    """, text(e.get("name")), id, String.valueOf(cycle.year()), cycle.monthName(), text(e.get("designation")), INITIATED, start, end,
                    text(e.get("managerName")), text(e.get("email")));
            created++;
        }
        Map<String, Object> result = overview(cycleMonth, year);
        result.put("message", created == 0 ? "Dates updated; everyone chosen already had this cycle open." : "Appraisal opened for " + created + " employee" + (created == 1 ? "" : "s") + ".");
        return result;
    }

    /* ============================ One employee ============================ */

    public Map<String, Object> member(String employeeId, String cycleMonth, Integer year) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        Map<String, Object> view = new LinkedHashMap<>(pms.overviewOf(employeeId, cycle.monthName(), cycle.year()));
        view.put("review", team.reviewOf(employeeId, cycle));
        return view;
    }

    /** action: save | done (close as PMS Done) | back-to-manager | reopen (employee can edit again). */
    @Transactional
    public Map<String, Object> finalize(String hrId, String employeeId, String cycleMonth, Integer year, Map<String, Object> body) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        String yearText = String.valueOf(cycle.year());
        String stage = jdbc.query("""
                SELECT pms_stage FROM pmstable WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC LIMIT 1
                """, rs -> rs.next() ? rs.getString(1) : null, employeeId, yearText, cycle.monthName());
        if (stage == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "This employee's appraisal has not been opened for the " + cycle.label() + " cycle.");
        String action = text(body.get("action")).isBlank() ? "save" : text(body.get("action"));
        String finalText = text(body.get("finalRating")).trim();
        Double finalRating = finalText.isEmpty() ? null : Math.round(Double.parseDouble(finalText) * 10) / 10.0;
        if (finalRating != null && (finalRating < 1 || finalRating > 10)) throw bad("The final rating must be between 1 and 10.");
        String designationChange = PmsTeamService.yesNo(body.get("designationChange"));
        String levelChange = PmsTeamService.yesNo(body.get("levelChange"));
        String revisionText = text(body.get("salaryRevisionDate")).trim();
        LocalDate revision = revisionText.isEmpty() ? null : date(revisionText, "salary revision date");

        String nextStage = switch (action) {
            case "done" -> {
                if (!REVIEWED.equals(stage) && !DONE.equals(stage)) throw bad("Only appraisals reviewed by the manager can be closed.");
                if (finalRating == null) throw bad("Add the final rating before closing.");
                if (designationChange.isBlank()) throw bad("Choose the designation change decision before closing.");
                yield DONE;
            }
            case "back-to-manager" -> {
                if (!REVIEWED.equals(stage) && !DONE.equals(stage)) throw bad("Only reviewed appraisals can be sent back to the manager.");
                yield SUBMITTED;
            }
            case "reopen" -> INITIATED;
            case "save" -> stage;
            default -> throw bad("Unknown action " + action + ".");
        };
        jdbc.update("""
                UPDATE pmstable SET designation_change = ?, level_change = ?, salary_revision_date = ?, pms_stage = ?
                WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)
                """, designationChange, levelChange, revision, nextStage, employeeId, yearText, cycle.monthName());
        jdbc.update("UPDATE performance_ratings SET final_rating = ?, updated_at = NOW() WHERE employee_id = ? AND assessment_year = ? AND appraisal_cycle = ?",
                finalRating, employeeId, yearText, cycle.monthName());
        return member(employeeId, cycleMonth, year);
    }

    /* ============================ AI ============================ */

    @SuppressWarnings("unchecked")
    public PmsAi.Calibration aiCalibration(String cycleMonth, Integer year) {
        Map<String, Object> overview = overview(cycleMonth, year);
        String table = table(overview);
        String label = text(((Map<String, Object>) overview.get("cycle")).get("label"));
        return PmsService.run(() -> ai.calibration(label, table));
    }

    @SuppressWarnings("unchecked")
    public PmsAi.CycleReport aiReport(String cycleMonth, Integer year) {
        Map<String, Object> overview = overview(cycleMonth, year);
        String table = table(overview);
        String label = text(((Map<String, Object>) overview.get("cycle")).get("label"));
        return PmsService.run(() -> ai.cycleReport(label, table));
    }

    /** One line per employee: names, roles, managers, stage and ratings only (no written reviews). */
    @SuppressWarnings("unchecked")
    private static String table(Map<String, Object> overview) {
        StringBuilder table = new StringBuilder("name | designation | manager | stage | self | manager | final | designation change\n");
        int withRatings = 0;
        for (Map<String, Object> r : (List<Map<String, Object>>) overview.get("members")) {
            if (r.get("selfRating") != null || r.get("managerRating") != null) withRatings++;
            table.append(text(r.get("name"))).append(" | ").append(text(r.get("designation"))).append(" | ").append(text(r.get("managerName"))).append(" | ")
                    .append(text(r.get("stage"))).append(" | ").append(text(r.get("selfRating"))).append(" | ").append(text(r.get("managerRating"))).append(" | ")
                    .append(text(r.get("finalRating"))).append(" | ").append(text(r.get("designationChange"))).append('\n');
        }
        if (withRatings == 0) throw bad("No ratings yet for this cycle, so there is nothing for the AI to analyse.");
        return table.toString();
    }

    @SuppressWarnings("unchecked")
    public PmsAi.FinalRecommendation aiFinal(String employeeId, String cycleMonth, Integer year) {
        Map<String, Object> view = member(employeeId, cycleMonth, year);
        Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        Map<String, Object> review = (Map<String, Object>) view.get("review");
        Map<String, Object> rating = (Map<String, Object>) view.get("rating");
        if (((Map<?, ?>) review.get("scores")).isEmpty()) throw bad("The manager has not rated this employee yet.");
        String decisions = "designation change: " + text(review.get("designationChange")) + ", level change: " + text(review.get("levelChange"));
        String label = text(((Map<String, Object>) view.get("cycle")).get("label"));
        return PmsService.run(() -> ai.finalRecommendation(text(profile.get("name")), text(profile.get("designation")), label,
                rating == null ? "" : String.valueOf(rating.get("ratings")), String.valueOf(review.get("scores")), text(review.get("summary")), decisions,
                PmsService.evaluationsText(view), PmsService.goalsText(view)));
    }

    /* ============================ Create / edit one employee's PMS ============================ */

    /** Everything the "Create PMS" form shows: employee details, experience, manager and the existing record for the cycle. */
    public Map<String, Object> prefill(String hrId, String employeeId, String cycleMonth, Integer year) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        Map<String, Object> e = jdbc.queryForList("""
                SELECT TRIM(u.employee_id) AS employeeId, u.name, COALESCE(u.email, '') AS email, COALESCE(u.designation, '') AS designation,
                       COALESCE(u.department, '') AS portalDepartment, d.phone_number AS phone, d.department, d.date_of_joining AS joiningDate,
                       d.total_experience AS totalExperience, d.reporting_manager AS managerName
                FROM portal_users u LEFT JOIN employee_details d
                  ON CONVERT(TRIM(d.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = CONVERT(TRIM(u.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                WHERE TRIM(u.employee_id) = TRIM(?) ORDER BY d.id DESC LIMIT 1
                """, employeeId).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee " + employeeId + " was not found."));
        Map<String, Object> record = jdbc.queryForList("""
                SELECT pms_stage, start_date, end_date, phone, department, gennext_experience, overall_experience, notified_at FROM pmstable
                WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?) ORDER BY id DESC LIMIT 1
                """, employeeId, String.valueOf(cycle.year()), cycle.monthName()).stream().findFirst().orElse(Map.of());
        String joining = text(e.get("joiningDate")).length() >= 10 ? text(e.get("joiningDate")).substring(0, 10) : "";
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("employeeId", text(e.get("employeeId")));
        result.put("name", text(e.get("name")));
        result.put("email", text(e.get("email")));
        result.put("phone", firstNonBlank(text(record.get("phone")), text(e.get("phone"))));
        result.put("designation", text(e.get("designation")));
        result.put("department", firstNonBlank(text(record.get("department")), text(e.get("department")), text(e.get("portalDepartment"))));
        result.put("managerName", text(e.get("managerName")));
        result.put("joiningDate", joining);
        result.put("gennextExperience", firstNonBlank(text(record.get("gennext_experience")), experienceSince(joining)));
        result.put("overallExperience", firstNonBlank(text(record.get("overall_experience")), text(e.get("totalExperience"))));
        result.put("stage", text(record.get("pms_stage")).isBlank() ? "Not initiated" : text(record.get("pms_stage")));
        result.put("startDate", dateText(record.get("start_date")));
        result.put("endDate", dateText(record.get("end_date")));
        result.put("notifiedAt", record.get("notified_at") == null ? "" : String.valueOf(record.get("notified_at")));
        result.put("cycle", Map.of("month", cycle.monthName(), "year", cycle.year(), "label", cycle.label(), "period", cycle.period()));
        result.put("senders", mailer.senders());
        result.put("aiConfigured", ai.configured());
        result.put("hr", hr(hrId));
        return result;
    }

    /** Creates (stage "Initiated by HR") or updates the employee's PMS record, then optionally emails the employee. */
    public Map<String, Object> saveRecord(String hrId, String employeeId, String cycleMonth, Integer year, Map<String, Object> body) {
        PmsService.Cycle cycle = cycle(cycleMonth, year);
        Map<String, Object> pre = prefill(hrId, employeeId, cycleMonth, year);
        LocalDate start = date(body.get("startDate"), "start date");
        LocalDate end = date(body.get("endDate"), "last date");
        if (end.isBefore(start)) throw bad("The last date must be after the start date.");
        String phone = limit(text(body.get("phone")), 40), department = limit(text(body.get("department")), 120);
        String gennext = limit(text(body.get("gennextExperience")), 40), overall = limit(text(body.get("overallExperience")), 40);
        String yearText = String.valueOf(cycle.year());
        boolean exists = !"Not initiated".equals(pre.get("stage"));
        if (exists) {
            jdbc.update("""
                    UPDATE pmstable SET start_date = ?, end_date = ?, phone = ?, department = ?, gennext_experience = ?, overall_experience = ?, manager_name = ?, designation = ?
                    WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)
                    """, start, end, phone, department, gennext, overall, text(pre.get("managerName")), text(pre.get("designation")), employeeId, yearText, cycle.monthName());
        } else {
            pms.insertWithId("pmstable", """
                    INSERT INTO pmstable (id, employee_name, employee_id, assessment_year, appraisal_cycle, designation, pms_stage, start_date, end_date, manager_name, email,
                        phone, department, gennext_experience, overall_experience, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                    """, text(pre.get("name")), text(pre.get("employeeId")), yearText, cycle.monthName(), text(pre.get("designation")), INITIATED, start, end,
                    text(pre.get("managerName")), text(pre.get("email")), phone, department, gennext, overall);
        }
        String message = exists ? "PMS details updated." : "PMS created and opened for " + pre.get("name") + ".";
        String mailError = "";
        if (Boolean.TRUE.equals(body.get("notify"))) {
            String from = text(body.get("from")).trim();
            String subject = text(body.get("subject")).trim();
            String text = text(body.get("body")).trim();
            String to = text(pre.get("email"));
            if (to.isBlank()) mailError = "The employee has no email address, so no email was sent.";
            else if (!mailer.senders().contains(from)) mailError = "That mailbox is not set up to send email yet, so no email was sent.";
            else if (subject.isBlank() || text.isBlank()) mailError = "The email subject or message was empty, so no email was sent.";
            else {
                try {
                    @SuppressWarnings("unchecked") Map<String, Object> hr = (Map<String, Object>) pre.get("hr");
                    mailer.send(from, text(hr.get("name")), to, subject, text, null);
                    jdbc.update("UPDATE pmstable SET notified_at = NOW(), notified_by = ? WHERE TRIM(employee_id) = TRIM(?) AND assessment_year = ? AND LOWER(appraisal_cycle) = LOWER(?)",
                            hrId, employeeId, yearText, cycle.monthName());
                    message += " Email sent to " + to + ".";
                } catch (Exception exception) {
                    mailError = "The PMS was saved, but the email could not be sent: " + exception.getMessage();
                }
            }
        }
        Map<String, Object> result = new LinkedHashMap<>(prefill(hrId, employeeId, cycleMonth, year));
        result.put("message", message);
        result.put("mailError", mailError);
        return result;
    }

    public PmsAi.InviteEmail aiInvite(String hrId, String employeeId, String cycleMonth, Integer year, Map<String, Object> body) {
        Map<String, Object> pre = prefill(hrId, employeeId, cycleMonth, year);
        @SuppressWarnings("unchecked") Map<String, Object> hr = (Map<String, Object>) pre.get("hr");
        @SuppressWarnings("unchecked") Map<String, Object> c = (Map<String, Object>) pre.get("cycle");
        return PmsService.run(() -> ai.pmsInvite(text(pre.get("name")), text(hr.get("name")), text(hr.get("designation")), text(c.get("label")), text(c.get("period")),
                text(body.get("startDate")), text(body.get("endDate")), text(pre.get("managerName")), portalUrl, text(body.get("note"))));
    }

    /* ============================ Excel ============================ */

    /** One employee's full appraisal as a workbook: summary, project evaluation, goals and ratings. */
    @SuppressWarnings("unchecked")
    public byte[] exportEmployee(String employeeId, String cycleMonth, Integer year) {
        Map<String, Object> view = member(employeeId, cycleMonth, year);
        Map<String, Object> profile = (Map<String, Object>) view.get("profile");
        Map<String, Object> review = (Map<String, Object>) view.get("review");
        Map<String, Object> rating = view.get("rating") == null ? Map.of() : (Map<String, Object>) view.get("rating");
        Map<String, Object> c = (Map<String, Object>) view.get("cycle");
        List<List<Object>> summary = new ArrayList<>();
        summary.add(List.of("Employee", text(profile.get("name"))));
        summary.add(List.of("Employee ID", text(profile.get("employeeId"))));
        summary.add(List.of("Designation", text(profile.get("designation"))));
        summary.add(List.of("Reporting manager", text(profile.get("reportingManager"))));
        summary.add(List.of("Appraisal cycle", text(c.get("label")) + " (" + text(c.get("period")) + ")"));
        summary.add(List.of("PMS status", text(review.get("stage"))));
        summary.add(List.of("Self rating (avg)", blankIfNull(rating.get("selfRating"))));
        summary.add(List.of("Manager rating (avg)", blankIfNull(review.get("managerRating"))));
        summary.add(List.of("Final rating", blankIfNull(review.get("finalRating"))));
        summary.add(List.of("Designation change", text(review.get("designationChange"))));
        summary.add(List.of("Level change", text(review.get("levelChange"))));
        summary.add(List.of("Salary revision date", text(review.get("salaryRevisionDate"))));
        summary.add(List.of("Self-review", text(rating.get("selfReview"))));
        summary.add(List.of("Manager summary", text(review.get("summary"))));
        List<List<Object>> pe = new ArrayList<>();
        ((Map<String, Object>) view.get("evaluations")).forEach((month, list) -> {
            for (Map<String, Object> p : (List<Map<String, Object>>) list) {
                pe.add(List.of(month, text(p.get("projectName")), text(p.get("customerName")), text(p.get("billing")), text(p.get("achievements"))));
            }
        });
        List<List<Object>> goals = new ArrayList<>();
        Map<String, Object> g = (Map<String, Object>) view.get("goals");
        for (String key : List.of("personal", "organization")) {
            int i = 1;
            for (Map<String, Object> goal : (List<Map<String, Object>>) g.get(key)) {
                goals.add(List.of("personal".equals(key) ? "Personal" : "Organisation", i++, text(goal.get("description")), text(goal.get("timeline"))));
            }
        }
        Map<String, Object> self = rating.get("ratings") == null ? Map.of() : (Map<String, Object>) rating.get("ratings");
        Map<String, Object> manager = (Map<String, Object>) review.get("scores");
        List<List<Object>> ratings = new ArrayList<>();
        for (String comp : PmsService.COMPETENCIES) ratings.add(List.of(comp.replace('_', ' '), blankIfNull(self.get(comp)), blankIfNull(manager.get(comp))));
        return AttendanceXlsx.build(List.of(
                new AttendanceXlsx.Sheet("Summary", List.of("Field", "Value"), summary, List.of(24, 90)),
                new AttendanceXlsx.Sheet("Project evaluation", List.of("Month", "Project", "Customer", "Billing", "Achievements"), pe, List.of(10, 28, 24, 9, 90)),
                new AttendanceXlsx.Sheet("Goals", List.of("Type", "#", "Goal", "Timeline"), goals, List.of(14, 5, 90, 12)),
                new AttendanceXlsx.Sheet("Ratings", List.of("Competency", "Self (1-10)", "Manager (1-10)"), ratings, List.of(26, 12, 15))));
    }

    @SuppressWarnings("unchecked")
    public byte[] export(String cycleMonth, Integer year) {
        Map<String, Object> overview = overview(cycleMonth, year);
        List<List<Object>> rows = new ArrayList<>();
        for (Map<String, Object> m : (List<Map<String, Object>>) overview.get("members")) {
            rows.add(List.of(text(m.get("employeeId")), text(m.get("name")), text(m.get("designation")), text(m.get("managerName")), m.get("monthsDone"),
                    m.get("goalsDone"), blankIfNull(m.get("selfRating")), blankIfNull(m.get("managerRating")), blankIfNull(m.get("finalRating")),
                    text(m.get("designationChange")), text(m.get("levelChange")), text(m.get("salaryRevisionDate")), text(m.get("stage"))));
        }
        List<List<Object>> byManager = new ArrayList<>();
        for (Map<String, Object> m : (Collection<Map<String, Object>>) overview.get("managers")) {
            byManager.add(List.of(text(m.get("manager")), m.get("total"), m.get("submitted"), m.get("reviewed"), m.get("done")));
        }
        return AttendanceXlsx.build(List.of(
                new AttendanceXlsx.Sheet("All employees", List.of("Employee ID", "Name", "Designation", "Reporting manager", "PE months", "Goals set",
                        "Self rating", "Manager rating", "Final rating", "Designation change", "Level change", "Salary revision date", "PMS status"),
                        rows, List.of(14, 26, 24, 24, 11, 10, 11, 14, 12, 18, 13, 20, 22)),
                new AttendanceXlsx.Sheet("By manager", List.of("Reporting manager", "Team size", "Waiting for manager", "Reviewed by manager", "PMS done"),
                        byManager, List.of(28, 11, 20, 20, 11))));
    }

    /* ============================ Helpers ============================ */

    /** Everyone except portal admins, with their latest reporting manager. */
    private List<Map<String, Object>> employees() {
        return jdbc.queryForList("""
                SELECT TRIM(u.employee_id) AS employeeId, u.name AS name, COALESCE(u.designation, '') AS designation, COALESCE(u.email, '') AS email,
                       COALESCE((SELECT d.reporting_manager FROM employee_details d
                                 WHERE CONVERT(TRIM(d.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = CONVERT(TRIM(u.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                                 ORDER BY d.id DESC LIMIT 1), '') AS managerName
                FROM portal_users u WHERE u.role <> 'ADMIN' ORDER BY u.name
                """);
    }

    private static LocalDate date(Object value, String what) {
        try { return LocalDate.parse(text(value).trim().substring(0, 10)); } catch (RuntimeException e) { throw bad("Enter a valid " + what + "."); }
    }

    private Map<String, Object> hr(String hrId) {
        return jdbc.queryForList("SELECT COALESCE(name, '') AS name, COALESCE(designation, '') AS designation, COALESCE(email, '') AS email FROM portal_users WHERE TRIM(employee_id) = TRIM(?)", hrId)
                .stream().findFirst().map(m -> (Map<String, Object>) new LinkedHashMap<>(m)).orElse(new LinkedHashMap<>(Map.of("name", "HR Team", "designation", "", "email", "")));
    }

    /** "3 yrs 4 mos" since the joining date, or empty when unknown. */
    static String experienceSince(String joining) {
        try {
            Period p = Period.between(LocalDate.parse(joining), LocalDate.now(ZoneId.of("Asia/Kolkata")));
            if (p.isNegative()) return "";
            return p.getYears() + (p.getYears() == 1 ? " yr " : " yrs ") + p.getMonths() + (p.getMonths() == 1 ? " mo" : " mos");
        } catch (RuntimeException e) {
            return "";
        }
    }

    private static String dateText(Object value) {
        return value == null ? "" : String.valueOf(value).substring(0, Math.min(10, String.valueOf(value).length()));
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) if (v != null && !v.isBlank()) return v.trim();
        return "";
    }

    private static String limit(String value, int max) {
        String v = value.trim();
        return v.length() <= max ? v : v.substring(0, max);
    }

    private static Object blankIfNull(Object value) {
        return value == null ? "" : value;
    }
}
