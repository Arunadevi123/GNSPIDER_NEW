package com.gennext.gnspider.notification;

import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Messages shown to a person in a popup the next time they open the portal: "You are the project manager of
 * Plm", "Saravanan PT gave you a task on Plm". Each message is shown until the person clicks Got it.
 */
@RestController
@RequestMapping("/api/popups")
public class LoginPopups {

    private static final Logger log = LoggerFactory.getLogger(LoginPopups.class);
    private static final String CREATE = "CREATE TABLE IF NOT EXISTS user_popups ("
            + " id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,"
            + " employee_id VARCHAR(32) NOT NULL,"
            + " title VARCHAR(200) NOT NULL,"
            + " message VARCHAR(1000) NULL,"
            + " path VARCHAR(200) NULL,"
            + " created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,"
            + " seen_at TIMESTAMP NULL,"
            + " KEY idx_user_popups_employee (employee_id, seen_at)"
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci";

    private final JdbcTemplate jdbc;

    public LoginPopups(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void createTable() {
        jdbc.execute(CREATE);
    }

    /** The signed-in person's unread messages, oldest first. */
    @GetMapping
    public List<Map<String, Object>> mine(Authentication auth) {
        if (auth == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in required.");
        return jdbc.queryForList("SELECT id, title, message, path, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt"
                + " FROM user_popups WHERE employee_id = ? AND seen_at IS NULL ORDER BY id LIMIT 50", auth.getName());
    }

    /** Got it: every unread message of the signed-in person is marked as seen. */
    @PutMapping("/seen")
    public Map<String, Object> seen(Authentication auth) {
        if (auth == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in required.");
        int marked = jdbc.update("UPDATE user_popups SET seen_at = CURRENT_TIMESTAMP WHERE employee_id = ? AND seen_at IS NULL", auth.getName());
        return Map.of("seen", marked);
    }

    /** Queues a message for one employee. Never fails the work that caused it. */
    public static void toEmployee(JdbcTemplate jdbc, String employeeId, String title, String message, String path) {
        if (employeeId == null || employeeId.isBlank()) return;
        try {
            jdbc.update("INSERT INTO user_popups (employee_id, title, message, path) VALUES (?, ?, ?, ?)",
                    employeeId.trim(), cut(title, 200), cut(message, 1000), path);
        } catch (RuntimeException exception) {
            log.warn("Could not queue a popup for {}: {}", employeeId, exception.getMessage());
        }
    }

    /** Queues a message for the portal user with this name (project managers are stored by name). */
    public static void toName(JdbcTemplate jdbc, String name, String title, String message, String path) {
        if (name == null || name.isBlank()) return;
        try {
            List<String> ids = jdbc.queryForList("SELECT employee_id FROM portal_users WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1",
                    String.class, name);
            if (!ids.isEmpty()) toEmployee(jdbc, ids.get(0), title, message, path);
        } catch (RuntimeException exception) {
            log.warn("Could not queue a popup for {}: {}", name, exception.getMessage());
        }
    }

    private static String cut(String value, int max) {
        if (value == null) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }
}
