package com.gennext.gnspider.recruitment;

import com.gennext.gnspider.attendance.AttendanceXlsx;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * AI-assisted recruitment: resumes are uploaded against a position, screened by the AI in the background,
 * confirmed by HR, then taken through interview rounds with AI-drafted invitations sent from company mailboxes.
 */
@Service
public class RecruitmentService {
    private static final Logger log = LoggerFactory.getLogger(RecruitmentService.class);
    private static final DateTimeFormatter PRETTY = DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy 'at' h:mm a", Locale.ENGLISH);
    private static final Set<String> RESULTS = Set.of("PENDING", "CLEARED", "SELECTED", "REJECTED", "NO_SHOW");
    private static final String CANDIDATE_COLUMNS = """
            c.id, c.job_id AS jobId, c.job_role AS jobRole, c.name, c.email, c.phone, c.experience_years AS experienceYears,
            c.current_company AS currentCompany, c.current_location AS currentLocation, c.skills, c.matched_skills AS matchedSkills,
            c.missing_skills AS missingSkills, c.ai_score AS aiScore, c.ai_recommendation AS aiRecommendation, c.ai_summary AS aiSummary,
            c.ai_reasons AS aiReasons, c.ai_status AS aiStatus, c.ai_error AS aiError, c.status, c.decision_note AS decisionNote,
            c.decided_by AS decidedBy, DATE_FORMAT(c.decided_at, '%Y-%m-%d %H:%i') AS decidedAt, c.duplicate_of AS duplicateOf,
            c.resume_file_name AS resumeFileName, c.uploaded_by AS uploadedBy, DATE_FORMAT(c.created_at, '%Y-%m-%d %H:%i') AS createdAt
            """;
    private static final String INTERVIEW_COLUMNS = """
            i.id, i.candidate_id AS candidateId, i.round_no AS roundNo, i.round_name AS roundName,
            DATE_FORMAT(i.scheduled_at, '%Y-%m-%dT%H:%i') AS scheduledAt, i.duration_minutes AS durationMinutes, i.mode,
            i.meeting_link AS meetingLink, i.venue, i.interviewer, i.result, i.feedback, i.invites_sent AS invitesSent,
            i.scheduled_by AS scheduledBy, i.result_by AS resultBy
            """;

    private final JdbcTemplate jdbc;
    private final RecruitmentAi ai;
    private final RecruitmentMailer mailer;
    private final String companyName;
    private final ExecutorService screeningPool;

    public RecruitmentService(JdbcTemplate jdbc, RecruitmentAi ai, RecruitmentMailer mailer,
            @Value("${company.name:GenNext PLM}") String companyName,
            @Value("${recruitment.ai.parallel-screenings:3}") int parallel) {
        this.jdbc = jdbc;
        this.ai = ai;
        this.mailer = mailer;
        this.companyName = companyName;
        this.screeningPool = Executors.newFixedThreadPool(Math.max(1, parallel), r -> {
            Thread thread = new Thread(r, "resume-screening");
            thread.setDaemon(true);
            return thread;
        });
    }

    @PreDestroy
    void stop() {
        screeningPool.shutdownNow();
    }

    /** Resumes that were waiting when the server last stopped are screened again. */
    @EventListener(ApplicationReadyEvent.class)
    void resumePending() {
        if (!ai.configured()) return;
        try {
            jdbc.queryForList("SELECT id FROM rec_candidate WHERE ai_status IN ('PENDING', 'RUNNING') ORDER BY id", Long.class).forEach(this::queue);
        } catch (RuntimeException exception) {
            log.warn("Could not resume pending screenings: {}", exception.getMessage());
        }
    }

    /* ============================ Setup ============================ */

    public Map<String, Object> config(Authentication auth) {
        Map<String, Object> me = me(auth);
        List<String> senders = mailer.senders();
        String mine = text(me.get("email")).toLowerCase(Locale.ROOT);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("aiConfigured", ai.configured());
        result.put("shortlistScore", ai.shortlistScore());
        result.put("senders", senders);
        result.put("defaultSender", senders.contains(mine) ? mine : senders.isEmpty() ? null : senders.get(0));
        result.put("me", me);
        result.put("companyName", companyName);
        return result;
    }

    public List<Map<String, Object>> jobs() {
        List<Map<String, Object>> jobs = jdbc.queryForList("""
                SELECT id, request_id AS requestId, DATE_FORMAT(submitted_date, '%Y-%m-%d') AS date, role, yoe, skills,
                       roles_responsibilities AS responsibilities, location, status
                FROM job_opportunity ORDER BY submitted_date DESC, id DESC
                """);
        Map<Long, Map<String, Object>> counts = new HashMap<>();
        jdbc.query("""
                SELECT job_id, COUNT(*), SUM(status = 'SHORTLISTED' OR status = 'INTERVIEWING'), SUM(status = 'REJECTED'),
                       SUM(status = 'SELECTED'), SUM(status = 'NEW')
                FROM rec_candidate WHERE job_id IS NOT NULL GROUP BY job_id
                """, rs -> {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("total", rs.getLong(2));
            c.put("shortlisted", rs.getLong(3));
            c.put("rejected", rs.getLong(4));
            c.put("selected", rs.getLong(5));
            c.put("toReview", rs.getLong(6));
            counts.put(rs.getLong(1), c);
        });
        for (Map<String, Object> job : jobs) job.put("counts", counts.getOrDefault(((Number) job.get("id")).longValue(), Map.of()));
        return jobs;
    }

    /* ============================ Candidates ============================ */

    public List<Map<String, Object>> candidates(Long jobId) {
        List<Map<String, Object>> rows = jobId == null
                ? jdbc.queryForList("SELECT " + CANDIDATE_COLUMNS + " FROM rec_candidate c ORDER BY c.id DESC")
                : jdbc.queryForList("SELECT " + CANDIDATE_COLUMNS + " FROM rec_candidate c WHERE c.job_id = ? ORDER BY c.id DESC", jobId);
        if (rows.isEmpty()) return rows;
        Map<Long, List<Map<String, Object>>> interviews = new HashMap<>();
        for (Map<String, Object> interview : jdbc.queryForList("SELECT " + INTERVIEW_COLUMNS + " FROM rec_interview i ORDER BY i.candidate_id, i.round_no")) {
            interviews.computeIfAbsent(((Number) interview.get("candidateId")).longValue(), k -> new ArrayList<>()).add(interview);
        }
        Map<Long, Long> mails = new HashMap<>();
        jdbc.query("SELECT candidate_id, COUNT(*) FROM rec_email_log WHERE status = 'SENT' GROUP BY candidate_id", rs -> {
            mails.put(rs.getLong(1), rs.getLong(2));
        });
        for (Map<String, Object> row : rows) {
            long id = ((Number) row.get("id")).longValue();
            row.put("interviews", interviews.getOrDefault(id, List.of()));
            row.put("emailsSent", mails.getOrDefault(id, 0L));
            splitLists(row);
        }
        return rows;
    }

    public List<Map<String, Object>> upload(long jobId, List<MultipartFile> files, Authentication auth) {
        Map<String, Object> job = job(jobId);
        if (files == null || files.isEmpty()) throw bad("Choose at least one resume to upload.");
        if (files.size() > 50) throw bad("Upload at most 50 resumes at a time.");
        String by = text(me(auth).get("name"));
        List<Long> ids = new ArrayList<>();
        List<String> skipped = new ArrayList<>();
        for (MultipartFile file : files) {
            String name = file.getOriginalFilename() == null ? "resume" : file.getOriginalFilename();
            try {
                byte[] data = file.getBytes();
                if (data.length == 0) { skipped.add(name + " (empty file)"); continue; }
                if (data.length > ResumeFiles.MAX_BYTES) { skipped.add(name + " (larger than 5 MB)"); continue; }
                ResumeFiles.Kind kind = ResumeFiles.kind(name, data);
                if (kind == null) { skipped.add(name + " (only PDF, Word .docx or .txt resumes are supported)"); continue; }
                jdbc.update("""
                        INSERT INTO rec_candidate (job_id, job_role, name, resume_file_name, resume_content_type, resume_data, uploaded_by, ai_status, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'NEW')
                        """, jobId, job.get("role"), baseName(name), limit(name, 255), ResumeFiles.contentType(kind), data, by,
                        ai.configured() ? "PENDING" : "SKIPPED");
                ids.add(jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class));
            } catch (IOException exception) {
                skipped.add(name + " (could not be read)");
            }
        }
        if (ids.isEmpty()) throw bad("No resume was uploaded: " + String.join("; ", skipped));
        ids.forEach(this::queue);
        List<Map<String, Object>> result = new ArrayList<>();
        for (Long id : ids) result.add(candidate(id));
        if (!skipped.isEmpty()) result.add(Map.of("skipped", skipped));
        return result;
    }

    public Map<String, Object> rescreen(long id) {
        if (!ai.configured()) throw bad("AI is not configured on the server yet.");
        candidate(id);
        jdbc.update("UPDATE rec_candidate SET ai_status = 'PENDING', ai_error = NULL WHERE id = ?", id);
        queue(id);
        return candidate(id);
    }

    private void queue(long id) {
        screeningPool.submit(() -> screen(id));
    }

    /** Runs in the background: reads the resume, asks the AI, stores the result. Never throws. */
    private void screen(long id) {
        try {
            int claimed = jdbc.update("UPDATE rec_candidate SET ai_status = 'RUNNING' WHERE id = ? AND ai_status = 'PENDING'", id);
            if (claimed == 0) return;
            Map<String, Object> row = jdbc.queryForMap("SELECT job_id, resume_file_name, resume_data FROM rec_candidate WHERE id = ?", id);
            Map<String, Object> job = job(((Number) row.get("job_id")).longValue());
            byte[] data = (byte[]) row.get("resume_data");
            ResumeFiles.Kind kind = ResumeFiles.kind(text(row.get("resume_file_name")), data);
            if (kind == null) throw new IllegalStateException("Unsupported resume file.");
            String text = switch (kind) {
                case PDF -> null;
                case DOCX -> ResumeFiles.docxText(data);
                case TEXT -> new String(data, StandardCharsets.UTF_8);
            };
            RecruitmentAi.Screening s = ai.screen(new RecruitmentAi.Position(text(job.get("role")), text(job.get("skills")), text(job.get("yoe")),
                    text(job.get("location")), text(job.get("responsibilities"))), kind, data, text);
            String recommendation = "SHORTLIST".equalsIgnoreCase(text(s.recommendation())) ? "SHORTLIST" : "REJECT";
            String email = limit(text(s.email()).trim(), 190);
            Long duplicate = email.isEmpty() ? null : jdbc.query(
                    "SELECT id FROM rec_candidate WHERE job_id = ? AND LOWER(email) = LOWER(?) AND id <> ? ORDER BY id LIMIT 1",
                    rs -> rs.next() ? rs.getLong(1) : null, row.get("job_id"), email, id);
            jdbc.update("""
                    UPDATE rec_candidate SET name = COALESCE(NULLIF(?, ''), name), email = ?, phone = ?, experience_years = ?, current_company = ?,
                           current_location = ?, skills = ?, matched_skills = ?, missing_skills = ?, ai_score = ?, ai_recommendation = ?,
                           ai_summary = ?, ai_reasons = ?, duplicate_of = ?, ai_status = 'DONE', ai_error = NULL
                    WHERE id = ?
                    """, limit(text(s.candidateName()).trim(), 160), email, limit(text(s.phone()), 60),
                    BigDecimal.valueOf(Math.max(0, Math.min(99.9, s.totalExperienceYears()))).setScale(1, java.math.RoundingMode.HALF_UP),
                    limit(text(s.currentCompany()), 255), limit(text(s.currentLocation()), 255), join(s.skills()), join(s.matchedSkills()),
                    join(s.missingSkills()), Math.max(0, Math.min(100, s.matchScore())), recommendation, text(s.summary()),
                    String.join("\n", s.reasons() == null ? List.of() : s.reasons()), duplicate, id);
        } catch (Exception exception) {
            log.warn("Resume screening failed for candidate {}: {}", id, exception.getMessage());
            try {
                jdbc.update("UPDATE rec_candidate SET ai_status = 'FAILED', ai_error = ? WHERE id = ?", limit(friendly(exception), 500), id);
            } catch (RuntimeException ignored) {
                // The database is unreachable as well; the row stays RUNNING and is retried on the next start.
            }
        }
    }

    /** HR confirms or overrides: SHORTLISTED, REJECTED, or NEW to undo. */
    public List<Map<String, Object>> decide(Collection<Long> ids, String decision, String note, Authentication auth) {
        String d = text(decision).toUpperCase(Locale.ROOT);
        if (!Set.of("SHORTLISTED", "REJECTED", "NEW").contains(d)) throw bad("Decision must be SHORTLISTED, REJECTED or NEW.");
        if (ids == null || ids.isEmpty()) throw bad("Choose at least one candidate.");
        String by = text(me(auth).get("name"));
        List<Map<String, Object>> result = new ArrayList<>();
        for (Long id : ids) {
            Map<String, Object> c = candidate(id);
            String status = text(c.get("status"));
            if (Set.of("INTERVIEWING", "SELECTED", "NOT_SELECTED").contains(status)) continue; // already in interviews
            jdbc.update("UPDATE rec_candidate SET status = ?, decision_note = ?, decided_by = ?, decided_at = NOW() WHERE id = ?",
                    d, "NEW".equals(d) ? null : limit(note, 500), "NEW".equals(d) ? null : by, id);
            result.add(candidate(id));
        }
        return result;
    }

    /** Applies the AI's recommendation to every screened candidate of a position that HR has not decided yet. */
    public Map<String, Object> acceptAi(long jobId, Authentication auth) {
        job(jobId);
        String by = text(me(auth).get("name"));
        int shortlisted = jdbc.update("""
                UPDATE rec_candidate SET status = 'SHORTLISTED', decided_by = ?, decided_at = NOW(), decision_note = 'Accepted AI recommendation'
                WHERE job_id = ? AND status = 'NEW' AND ai_status = 'DONE' AND ai_recommendation = 'SHORTLIST'
                """, by, jobId);
        int rejected = jdbc.update("""
                UPDATE rec_candidate SET status = 'REJECTED', decided_by = ?, decided_at = NOW(), decision_note = 'Accepted AI recommendation'
                WHERE job_id = ? AND status = 'NEW' AND ai_status = 'DONE' AND ai_recommendation = 'REJECT'
                """, by, jobId);
        return Map.of("shortlisted", shortlisted, "rejected", rejected);
    }

    public Map<String, Object> updateContact(long id, Map<String, Object> body) {
        candidate(id);
        jdbc.update("UPDATE rec_candidate SET name = ?, email = ?, phone = ? WHERE id = ?",
                limit(required(body, "name"), 160), limit(text(body.get("email")).trim(), 190), limit(text(body.get("phone")), 60), id);
        return candidate(id);
    }

    public Map<String, Object> resume(long id) {
        return jdbc.query("SELECT resume_file_name, resume_content_type, resume_data FROM rec_candidate WHERE id = ?", rs -> {
            if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Candidate not found.");
            Map<String, Object> file = new HashMap<>();
            file.put("name", rs.getString(1));
            file.put("type", rs.getString(2));
            file.put("data", rs.getBytes(3));
            return file;
        }, id);
    }

    public void delete(long id) {
        candidate(id);
        jdbc.update("DELETE FROM rec_email_log WHERE candidate_id = ?", id);
        jdbc.update("DELETE FROM rec_interview WHERE candidate_id = ?", id);
        jdbc.update("DELETE FROM rec_candidate WHERE id = ?", id);
    }

    /* ============================ Interviews ============================ */

    public Map<String, Object> schedule(long candidateId, Map<String, Object> body, Authentication auth) {
        Map<String, Object> c = candidate(candidateId);
        String status = text(c.get("status"));
        if (!Set.of("SHORTLISTED", "INTERVIEWING").contains(status)) throw bad("Only shortlisted candidates can be scheduled for an interview.");
        Integer pending = jdbc.queryForObject("SELECT COUNT(*) FROM rec_interview WHERE candidate_id = ? AND result = 'PENDING'", Integer.class, candidateId);
        if (pending != null && pending > 0) throw bad("This candidate already has a round waiting for its result. Record that result first.");
        Integer last = jdbc.queryForObject("SELECT COALESCE(MAX(round_no), 0) FROM rec_interview WHERE candidate_id = ?", Integer.class, candidateId);
        int round = (last == null ? 0 : last) + 1;
        Fields f = fields(body, round);
        jdbc.update("""
                INSERT INTO rec_interview (candidate_id, round_no, round_name, scheduled_at, duration_minutes, mode, meeting_link, venue, interviewer, scheduled_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, candidateId, round, f.roundName, f.at, f.duration, f.mode, f.link, f.venue, f.interviewer, text(me(auth).get("name")));
        jdbc.update("UPDATE rec_candidate SET status = 'INTERVIEWING' WHERE id = ?", candidateId);
        return interview(jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class));
    }

    public Map<String, Object> reschedule(long interviewId, Map<String, Object> body) {
        Map<String, Object> i = interview(interviewId);
        if (!"PENDING".equals(i.get("result"))) throw bad("This round already has a result; schedule a new round instead.");
        Fields f = fields(body, ((Number) i.get("roundNo")).intValue());
        jdbc.update("UPDATE rec_interview SET round_name = ?, scheduled_at = ?, duration_minutes = ?, mode = ?, meeting_link = ?, venue = ?, interviewer = ? WHERE id = ?",
                f.roundName, f.at, f.duration, f.mode, f.link, f.venue, f.interviewer, interviewId);
        return interview(interviewId);
    }

    public Map<String, Object> draftInvite(long interviewId, String note, Authentication auth) {
        if (!ai.configured()) throw bad("AI is not configured on the server yet. Write the email yourself, or ask the admin to add the AI key.");
        Map<String, Object> i = interview(interviewId);
        Map<String, Object> c = candidate(((Number) i.get("candidateId")).longValue());
        Map<String, Object> me = me(auth);
        LocalDateTime at = LocalDateTime.parse(text(i.get("scheduledAt")));
        Map<String, Object> config = config(auth);
        try {
            RecruitmentAi.EmailDraft draft = ai.draftInvite(new RecruitmentAi.InviteFacts(text(c.get("name")), text(c.get("jobRole")),
                    text(i.get("roundName")), ((Number) i.get("roundNo")).intValue(), at.format(PRETTY), ((Number) i.get("durationMinutes")).intValue(),
                    text(i.get("mode")), text(i.get("meetingLink")), text(i.get("venue")), text(i.get("interviewer")),
                    text(me.get("name")), text(me.get("designation")), text(config.get("defaultSender")), companyName, note));
            return Map.of("subject", draft.subject(), "body", draft.body(), "to", text(c.get("email")));
        } catch (RuntimeException exception) {
            throw bad(friendly(exception));
        }
    }

    public Map<String, Object> sendInvite(long interviewId, Map<String, Object> body, Authentication auth) {
        Map<String, Object> i = interview(interviewId);
        long candidateId = ((Number) i.get("candidateId")).longValue();
        Map<String, Object> c = candidate(candidateId);
        String to = text(body.get("to")).isBlank() ? text(c.get("email")) : text(body.get("to")).trim();
        if (!to.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw bad("The candidate has no valid email address. Edit the candidate's email first.");
        String from = required(body, "from");
        String subject = required(body, "subject");
        String text = required(body, "body");
        Map<String, Object> me = me(auth);
        String fromName = text(me.get("name"));
        LocalDateTime at = LocalDateTime.parse(text(i.get("scheduledAt")));
        String where = text(i.get("meetingLink")).isBlank() ? text(i.get("venue")) : text(i.get("meetingLink"));
        RecruitmentMailer.Invite invite = new RecruitmentMailer.Invite(at, ((Number) i.get("durationMinutes")).intValue(),
                text(i.get("roundName")) + " interview - " + text(c.get("jobRole")) + " - " + companyName, where,
                "Interview with " + companyName + " for " + text(c.get("jobRole")) + (where.isBlank() ? "" : ". Join: " + where));
        String status = "SENT";
        String error = null;
        try {
            mailer.send(from, fromName, to, subject, text, invite);
        } catch (Exception exception) {
            status = "FAILED";
            error = friendly(exception);
            log.warn("Interview invite to candidate {} failed: {}", candidateId, exception.getMessage());
        }
        jdbc.update("""
                INSERT INTO rec_email_log (candidate_id, interview_id, kind, from_email, from_name, to_email, subject, body, status, error, sent_by)
                VALUES (?, ?, 'INTERVIEW_INVITE', ?, ?, ?, ?, ?, ?, ?, ?)
                """, candidateId, interviewId, from, fromName, to, limit(subject, 300), text, status, limit(error, 500), fromName);
        if (!"SENT".equals(status)) throw bad("The email could not be sent: " + error);
        jdbc.update("UPDATE rec_interview SET invites_sent = invites_sent + 1 WHERE id = ?", interviewId);
        if (!to.equalsIgnoreCase(text(c.get("email")))) jdbc.update("UPDATE rec_candidate SET email = ? WHERE id = ?", limit(to, 190), candidateId);
        return interview(interviewId);
    }

    /** Records a round's outcome: CLEARED (go to next round), SELECTED (final), REJECTED, NO_SHOW. */
    public Map<String, Object> recordResult(long interviewId, Map<String, Object> body, Authentication auth) {
        Map<String, Object> i = interview(interviewId);
        String result = text(body.get("result")).toUpperCase(Locale.ROOT);
        if (!RESULTS.contains(result) || "PENDING".equals(result)) throw bad("Result must be CLEARED, SELECTED, REJECTED or NO_SHOW.");
        jdbc.update("UPDATE rec_interview SET result = ?, feedback = ?, result_by = ? WHERE id = ?",
                result, text(body.get("feedback")), text(me(auth).get("name")), interviewId);
        String candidateStatus = switch (result) {
            case "SELECTED" -> "SELECTED";
            case "REJECTED" -> "NOT_SELECTED";
            default -> "INTERVIEWING";
        };
        jdbc.update("UPDATE rec_candidate SET status = ? WHERE id = ?", candidateStatus, i.get("candidateId"));
        return interview(interviewId);
    }

    public List<Map<String, Object>> emails(long candidateId) {
        return jdbc.queryForList("""
                SELECT id, interview_id AS interviewId, kind, from_email AS fromEmail, from_name AS fromName, to_email AS toEmail,
                       subject, body, status, error, sent_by AS sentBy, DATE_FORMAT(sent_at, '%Y-%m-%d %H:%i') AS sentAt
                FROM rec_email_log WHERE candidate_id = ? ORDER BY id DESC
                """, candidateId);
    }

    /* ============================ Excel reports ============================ */

    /** Shortlisted / rejected / still-to-review candidates, one sheet each. */
    public byte[] screeningReport(Long jobId) {
        List<Map<String, Object>> rows = candidates(jobId);
        List<String> header = List.of("Candidate ID", "Position", "Name", "Email", "Phone", "Experience (yrs)", "Current company", "Location",
                "AI score", "AI recommendation", "Matched skills", "Missing skills", "AI summary", "Status", "Decided by", "Decided at", "HR note", "Resume file", "Uploaded on");
        List<Integer> widths = List.of(12, 26, 24, 30, 16, 12, 24, 18, 9, 14, 40, 34, 60, 14, 20, 17, 30, 30, 17);
        List<List<Object>> shortlisted = new ArrayList<>();
        List<List<Object>> rejected = new ArrayList<>();
        List<List<Object>> review = new ArrayList<>();
        for (Map<String, Object> c : rows) {
            List<Object> line = new ArrayList<>(List.of(c.get("id"), text(c.get("jobRole")), text(c.get("name")), text(c.get("email")), text(c.get("phone")),
                    c.get("experienceYears") == null ? "" : c.get("experienceYears"), text(c.get("currentCompany")), text(c.get("currentLocation")),
                    c.get("aiScore") == null ? "" : c.get("aiScore"), text(c.get("aiRecommendation")), joinList(c.get("matchedSkills")),
                    joinList(c.get("missingSkills")), text(c.get("aiSummary")), label(text(c.get("status"))), text(c.get("decidedBy")),
                    text(c.get("decidedAt")), text(c.get("decisionNote")), text(c.get("resumeFileName")), text(c.get("createdAt"))));
            switch (text(c.get("status"))) {
                case "REJECTED" -> rejected.add(line);
                case "NEW" -> review.add(line);
                default -> shortlisted.add(line);
            }
        }
        return AttendanceXlsx.build(List.of(
                new AttendanceXlsx.Sheet("Shortlisted", header, shortlisted, widths),
                new AttendanceXlsx.Sheet("Rejected", header, rejected, widths),
                new AttendanceXlsx.Sheet("Pending HR review", header, review, widths)));
    }

    /** Interview log, per-candidate totals, per-round selected/rejected counts and every email sent. */
    public byte[] interviewReport(Long jobId) {
        List<Map<String, Object>> candidates = candidates(jobId);
        Map<Long, Map<String, Object>> byId = new HashMap<>();
        for (Map<String, Object> c : candidates) byId.put(((Number) c.get("id")).longValue(), c);

        List<List<Object>> log = new ArrayList<>();
        List<List<Object>> perCandidate = new ArrayList<>();
        Map<Integer, int[]> perRound = new TreeMap<>(); // conducted, cleared, selected, rejected, no-show, pending
        Map<Integer, String> roundNames = new HashMap<>();
        for (Map<String, Object> c : candidates) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> rounds = (List<Map<String, Object>>) c.get("interviews");
            if (rounds.isEmpty()) continue;
            int invites = 0;
            for (Map<String, Object> r : rounds) {
                int no = ((Number) r.get("roundNo")).intValue();
                String result = text(r.get("result"));
                invites += ((Number) r.get("invitesSent")).intValue();
                roundNames.putIfAbsent(no, text(r.get("roundName")));
                int[] t = perRound.computeIfAbsent(no, k -> new int[6]);
                switch (result) {
                    case "CLEARED" -> { t[0]++; t[1]++; }
                    case "SELECTED" -> { t[0]++; t[2]++; }
                    case "REJECTED" -> { t[0]++; t[3]++; }
                    case "NO_SHOW" -> t[4]++;
                    default -> t[5]++;
                }
                log.add(List.of(c.get("id"), text(c.get("name")), text(c.get("email")), text(c.get("jobRole")), no, text(r.get("roundName")),
                        text(r.get("scheduledAt")).replace('T', ' '), text(r.get("mode")), text(r.get("interviewer")),
                        text(r.get("meetingLink")).isBlank() ? text(r.get("venue")) : text(r.get("meetingLink")),
                        r.get("invitesSent"), label(result), text(r.get("feedback")), text(r.get("scheduledBy")), text(r.get("resultBy"))));
            }
            Map<String, Object> lastRound = rounds.get(rounds.size() - 1);
            perCandidate.add(List.of(c.get("id"), text(c.get("name")), text(c.get("email")), text(c.get("jobRole")), c.get("aiScore") == null ? "" : c.get("aiScore"),
                    rounds.size(), invites, c.get("emailsSent"), text(lastRound.get("roundName")), label(text(lastRound.get("result"))), label(text(c.get("status")))));
        }
        List<List<Object>> roundRows = new ArrayList<>();
        int[] total = new int[6];
        for (Map.Entry<Integer, int[]> e : perRound.entrySet()) {
            int[] t = e.getValue();
            roundRows.add(List.of(e.getKey(), roundNames.getOrDefault(e.getKey(), ""), t[0] + t[4] + t[5], t[0], t[1], t[2], t[3], t[4], t[5]));
            for (int k = 0; k < 6; k++) total[k] += t[k];
        }
        if (!roundRows.isEmpty()) roundRows.add(List.of("Total", "", total[0] + total[4] + total[5], total[0], total[1], total[2], total[3], total[4], total[5]));

        List<List<Object>> mailRows = new ArrayList<>();
        for (Map<String, Object> m : jdbc.queryForList("""
                SELECT e.candidate_id, c.name, e.kind, e.from_email, e.from_name, e.to_email, e.subject, e.status, e.error,
                       DATE_FORMAT(e.sent_at, '%Y-%m-%d %H:%i') AS sent_at, c.job_id
                FROM rec_email_log e JOIN rec_candidate c ON c.id = e.candidate_id ORDER BY e.id DESC
                """)) {
            if (jobId != null && (m.get("job_id") == null || ((Number) m.get("job_id")).longValue() != jobId)) continue;
            mailRows.add(List.of(m.get("candidate_id"), text(m.get("name")), label(text(m.get("kind"))), text(m.get("from_name")), text(m.get("from_email")),
                    text(m.get("to_email")), text(m.get("subject")), text(m.get("status")), text(m.get("error")), text(m.get("sent_at"))));
        }
        return AttendanceXlsx.build(List.of(
                new AttendanceXlsx.Sheet("Round summary",
                        List.of("Round", "Round name", "Scheduled", "Conducted", "Cleared (next round)", "Selected", "Rejected", "No show", "Result pending"),
                        roundRows, List.of(8, 22, 11, 11, 18, 10, 10, 10, 14)),
                new AttendanceXlsx.Sheet("Candidate summary",
                        List.of("Candidate ID", "Name", "Email", "Position", "AI score", "Rounds held", "Interview invites sent", "Total emails sent", "Last round", "Last round result", "Final status"),
                        perCandidate, List.of(12, 24, 30, 26, 9, 11, 18, 15, 20, 16, 16)),
                new AttendanceXlsx.Sheet("Interview log",
                        List.of("Candidate ID", "Name", "Email", "Position", "Round", "Round name", "Date & time (IST)", "Mode", "Interviewer", "Link / venue", "Invites sent", "Result", "Feedback", "Scheduled by", "Result by"),
                        log, List.of(12, 24, 30, 26, 7, 20, 17, 12, 22, 40, 11, 14, 50, 20, 20)),
                new AttendanceXlsx.Sheet("Emails sent",
                        List.of("Candidate ID", "Name", "Type", "Sent by", "From mailbox", "To", "Subject", "Status", "Error", "Sent at"),
                        mailRows, List.of(12, 24, 18, 20, 30, 30, 50, 9, 40, 17))));
    }

    /* ============================ Helpers ============================ */

    private record Fields(String roundName, String at, int duration, String mode, String link, String venue, String interviewer) {}

    private static Fields fields(Map<String, Object> body, int round) {
        String when = required(body, "scheduledAt");
        LocalDateTime at;
        try { at = LocalDateTime.parse(when.length() == 16 ? when + ":00" : when); }
        catch (DateTimeParseException exception) { throw bad("Enter a valid interview date and time."); }
        int duration;
        try { duration = body.get("durationMinutes") == null ? 45 : Integer.parseInt(text(body.get("durationMinutes"))); }
        catch (NumberFormatException exception) { throw bad("Duration must be a number of minutes."); }
        if (duration < 10 || duration > 480) throw bad("Duration must be between 10 and 480 minutes.");
        String mode = text(body.get("mode")).isBlank() ? "Online" : text(body.get("mode"));
        String link = text(body.get("meetingLink")).trim();
        String venue = text(body.get("venue")).trim();
        if ("Online".equalsIgnoreCase(mode) && link.isEmpty()) throw bad("Add the meeting link for an online interview.");
        if (!"Online".equalsIgnoreCase(mode) && venue.isEmpty() && !"Phone".equalsIgnoreCase(mode)) throw bad("Add the venue for an in-person interview.");
        String name = text(body.get("roundName")).isBlank() ? (round == 1 ? "Technical Round 1" : "Round " + round) : text(body.get("roundName"));
        return new Fields(limit(name, 120), at.toString().replace('T', ' '), duration, limit(mode, 30), limit(link, 500), limit(venue, 255), limit(text(body.get("interviewer")), 255));
    }

    private Map<String, Object> me(Authentication auth) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT name, email, designation FROM portal_users WHERE employee_id = ?", auth.getName());
        Map<String, Object> row = rows.isEmpty() ? Map.of() : rows.get(0);
        Map<String, Object> me = new LinkedHashMap<>();
        me.put("employeeId", auth.getName());
        me.put("name", text(row.get("name")).isBlank() ? auth.getName() : text(row.get("name")));
        me.put("email", text(row.get("email")));
        me.put("designation", text(row.get("designation")));
        return me;
    }

    private Map<String, Object> job(long jobId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, role, yoe, skills, roles_responsibilities AS responsibilities, location FROM job_opportunity WHERE id = ?
                """, jobId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Position not found.");
        return rows.get(0);
    }

    private Map<String, Object> candidate(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT " + CANDIDATE_COLUMNS + " FROM rec_candidate c WHERE c.id = ?", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Candidate not found.");
        Map<String, Object> row = rows.get(0);
        row.put("interviews", jdbc.queryForList("SELECT " + INTERVIEW_COLUMNS + " FROM rec_interview i WHERE i.candidate_id = ? ORDER BY i.round_no", id));
        row.put("emailsSent", jdbc.queryForObject("SELECT COUNT(*) FROM rec_email_log WHERE candidate_id = ? AND status = 'SENT'", Long.class, id));
        splitLists(row);
        return row;
    }

    private Map<String, Object> interview(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT " + INTERVIEW_COLUMNS + " FROM rec_interview i WHERE i.id = ?", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Interview not found.");
        return rows.get(0);
    }

    private static void splitLists(Map<String, Object> row) {
        for (String key : List.of("skills", "matchedSkills", "missingSkills")) row.put(key, split(text(row.get(key)), "\\|"));
        row.put("aiReasons", split(text(row.get("aiReasons")), "\n"));
    }

    private static List<String> split(String value, String separator) {
        if (value.isBlank()) return List.of();
        return java.util.Arrays.stream(value.split(separator)).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static String join(List<String> values) {
        return values == null ? "" : String.join(" | ", values.stream().map(v -> v.replace("|", "/").trim()).filter(v -> !v.isEmpty()).toList());
    }

    private static String joinList(Object value) {
        return value instanceof List<?> list ? String.join(", ", list.stream().map(String::valueOf).toList()) : text(value);
    }

    private static String label(String code) {
        return switch (code) {
            case "NEW" -> "Pending HR review";
            case "SHORTLISTED" -> "Shortlisted";
            case "REJECTED" -> "Rejected";
            case "INTERVIEWING" -> "Interviewing";
            case "SELECTED" -> "Selected";
            case "NOT_SELECTED" -> "Not selected";
            case "CLEARED" -> "Cleared";
            case "NO_SHOW" -> "No show";
            case "PENDING" -> "Result pending";
            case "INTERVIEW_INVITE" -> "Interview invite";
            default -> code;
        };
    }

    private static String friendly(Exception exception) {
        String message = exception.getMessage() == null ? exception.getClass().getSimpleName() : exception.getMessage();
        if (exception instanceof org.springframework.mail.MailAuthenticationException) {
            return "The mailbox rejected the login. Check its password, and that SMTP sending is allowed for it in Microsoft 365.";
        }
        if (exception instanceof com.anthropic.errors.UnauthorizedException) return "The AI key is not valid. Ask the admin to check ANTHROPIC_API_KEY.";
        if (exception instanceof com.anthropic.errors.RateLimitException) return "The AI is busy right now. Please try again in a minute.";
        if (exception instanceof com.anthropic.errors.AnthropicServiceException) return "The AI service returned an error: " + message;
        return message;
    }

    private static String baseName(String fileName) {
        String name = fileName.replaceAll("\\.[A-Za-z0-9]+$", "").replaceAll("[_\\-]+", " ").trim();
        return limit(name.isEmpty() ? "Candidate" : name, 160);
    }

    private static String required(Map<String, Object> body, String key) {
        String value = text(body.get(key)).trim();
        if (value.isEmpty()) throw bad("Please fill in " + key + ".");
        return value;
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static String limit(String value, int max) {
        if (value == null) return null;
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
