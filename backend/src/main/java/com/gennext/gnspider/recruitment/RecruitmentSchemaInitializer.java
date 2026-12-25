package com.gennext.gnspider.recruitment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Creates the AI recruitment tables when they are missing. Existing recruitment tables are left untouched. */
@Component
public class RecruitmentSchemaInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(RecruitmentSchemaInitializer.class);
    private final JdbcTemplate jdbc;

    public RecruitmentSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            // One row per uploaded resume, with what the AI read from it and the HR decision.
            jdbc.execute("""
                    CREATE TABLE IF NOT EXISTS rec_candidate (
                        id BIGINT AUTO_INCREMENT PRIMARY KEY,
                        job_id BIGINT NULL,
                        job_role VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        name VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        email VARCHAR(190) CHARACTER SET utf8mb4 NULL,
                        phone VARCHAR(60) CHARACTER SET utf8mb4 NULL,
                        experience_years DECIMAL(4,1) NULL,
                        current_company VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        current_location VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        skills TEXT CHARACTER SET utf8mb4 NULL,
                        matched_skills TEXT CHARACTER SET utf8mb4 NULL,
                        missing_skills TEXT CHARACTER SET utf8mb4 NULL,
                        ai_score INT NULL,
                        ai_recommendation VARCHAR(20) NULL,
                        ai_summary TEXT CHARACTER SET utf8mb4 NULL,
                        ai_reasons TEXT CHARACTER SET utf8mb4 NULL,
                        ai_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                        ai_error VARCHAR(500) CHARACTER SET utf8mb4 NULL,
                        status VARCHAR(20) NOT NULL DEFAULT 'NEW',
                        decision_note VARCHAR(500) CHARACTER SET utf8mb4 NULL,
                        decided_by VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        decided_at DATETIME NULL,
                        duplicate_of BIGINT NULL,
                        resume_file_name VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        resume_content_type VARCHAR(120) NULL,
                        resume_data LONGBLOB NULL,
                        uploaded_by VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        INDEX idx_rec_candidate_job (job_id, id),
                        INDEX idx_rec_candidate_email (email)
                    ) DEFAULT CHARSET=utf8mb4
                    """);
            // One row per interview round scheduled for a candidate.
            jdbc.execute("""
                    CREATE TABLE IF NOT EXISTS rec_interview (
                        id BIGINT AUTO_INCREMENT PRIMARY KEY,
                        candidate_id BIGINT NOT NULL,
                        round_no INT NOT NULL,
                        round_name VARCHAR(120) CHARACTER SET utf8mb4 NOT NULL,
                        scheduled_at DATETIME NOT NULL,
                        duration_minutes INT NOT NULL DEFAULT 45,
                        mode VARCHAR(30) NOT NULL,
                        meeting_link VARCHAR(500) CHARACTER SET utf8mb4 NULL,
                        venue VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        interviewer VARCHAR(255) CHARACTER SET utf8mb4 NULL,
                        result VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                        feedback TEXT CHARACTER SET utf8mb4 NULL,
                        invites_sent INT NOT NULL DEFAULT 0,
                        scheduled_by VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        result_by VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        INDEX idx_rec_interview_candidate (candidate_id, round_no)
                    ) DEFAULT CHARSET=utf8mb4
                    """);
            // Every email sent to a candidate, successful or not.
            jdbc.execute("""
                    CREATE TABLE IF NOT EXISTS rec_email_log (
                        id BIGINT AUTO_INCREMENT PRIMARY KEY,
                        candidate_id BIGINT NOT NULL,
                        interview_id BIGINT NULL,
                        kind VARCHAR(30) NOT NULL,
                        from_email VARCHAR(190) NOT NULL,
                        from_name VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        to_email VARCHAR(190) CHARACTER SET utf8mb4 NOT NULL,
                        subject VARCHAR(300) CHARACTER SET utf8mb4 NOT NULL,
                        body TEXT CHARACTER SET utf8mb4 NOT NULL,
                        status VARCHAR(20) NOT NULL,
                        error VARCHAR(500) CHARACTER SET utf8mb4 NULL,
                        sent_by VARCHAR(160) CHARACTER SET utf8mb4 NULL,
                        sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        INDEX idx_rec_email_candidate (candidate_id)
                    ) DEFAULT CHARSET=utf8mb4
                    """);
        } catch (RuntimeException exception) {
            log.warn("Recruitment schema check skipped: {}", exception.getMessage());
        }
    }
}
