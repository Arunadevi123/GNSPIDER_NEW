package com.gennext.gnspider.attendance;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * No punch-in on a working day means leave. For every past weekday that is not a company holiday, an active employee
 * with no punch-in and no leave request covering the day gets a leave saved in {@code apply_leave}
 * (type {@value #LEAVE_TYPE}, status {@value #STATUS}, non-paid). If a punch-in is added for that day later, for
 * example by an approved attendance correction, the automatic leave is removed again.
 *
 * <p>Runs when the application starts and then every hour; each run is safe to repeat. Days before
 * {@code attendance.auto-leave-from} are never touched, and each run looks back at most
 * {@code attendance.auto-leave-lookback-days} days.
 */
@Component
public class AutoLeaveJob {
    public static final String LEAVE_TYPE = "Leave (No punch-in)";
    public static final String STATUS = "Approved by System";
    private static final Logger log = LoggerFactory.getLogger(AutoLeaveJob.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    /** Compares employee ids across tables whose columns use different collations. */
    private static final String SAME_ID = "CONVERT(TRIM(%s) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci = CONVERT(TRIM(%s) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci";

    private final JdbcTemplate jdbc;
    private final LocalDate from;
    private final int lookbackDays;

    public AutoLeaveJob(JdbcTemplate jdbc,
            @Value("${attendance.auto-leave-from:2026-12-24}") String from,
            @Value("${attendance.auto-leave-lookback-days:7}") int lookbackDays) {
        this.jdbc = jdbc;
        this.from = LocalDate.parse(from.trim());
        this.lookbackDays = Math.max(1, lookbackDays);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        run();
    }

    @Scheduled(cron = "0 5 * * * *", zone = "Asia/Kolkata")
    public void hourly() {
        run();
    }

    private void run() {
        try {
            int removed = removeLeavesWithPunchIn();
            int added = markMissedDays();
            if (added > 0 || removed > 0) log.info("Automatic leave: {} added, {} removed after a punch-in.", added, removed);
        } catch (RuntimeException exception) {
            log.warn("Automatic leave skipped: {}", exception.getMessage());
        }
    }

    /** Saves a leave for each employee who did not punch in on a past working day. Returns the rows added. */
    synchronized int markMissedDays() {
        LocalDate today = LocalDate.now(IST);
        LocalDate start = today.minusDays(lookbackDays);
        if (start.isBefore(from)) start = from;
        int added = 0;
        for (LocalDate day = start; day.isBefore(today); day = day.plusDays(1)) {
            if (!isWorkingDay(day)) continue;
            String date = day.toString();
            added += jdbc.update("""
                    INSERT INTO apply_leave (employee_name, employee_id, date, end_date, leave_type,
                        number_of_days, leave_reason, status, non_paid_leave)
                    SELECT u.name, TRIM(u.employee_id), ?, ?, ?, '1', ?, ?, '1'
                    FROM portal_users u
                    WHERE u.role <> 'ADMIN' AND u.employee_id IS NOT NULL AND TRIM(u.employee_id) <> ''
                      AND NOT EXISTS (SELECT 1 FROM attendance a
                                      WHERE %s AND a.attendance_date = ?
                                        AND a.login_time IS NOT NULL AND TRIM(a.login_time) <> '')
                      AND NOT EXISTS (SELECT 1 FROM apply_leave l
                                      WHERE %s AND ? BETWEEN l.date AND COALESCE(l.end_date, l.date)
                                        AND LOWER(COALESCE(l.status, '')) NOT LIKE '%%reject%%')
                      AND NOT EXISTS (SELECT 1 FROM employee_exits x WHERE %s AND x.last_working_day < ?)
                      AND NOT EXISTS (SELECT 1 FROM employee_details d WHERE %s AND d.date_of_joining > ?)
                    """.formatted(same("a.employee_id", "u.employee_id"), same("l.employee_id", "u.employee_id"),
                            same("x.employee_id", "u.employee_id"), same("d.employee_id", "u.employee_id")),
                    date, date, LEAVE_TYPE, "No punch-in on " + date + ". Marked as leave automatically.", STATUS,
                    date, date, date, date);
        }
        return added;
    }

    /** Removes automatic leaves for days that now have a punch-in. Returns the rows removed. */
    synchronized int removeLeavesWithPunchIn() {
        return jdbc.update("""
                DELETE l FROM apply_leave l
                WHERE l.leave_type = ? AND l.status = ?
                  AND EXISTS (SELECT 1 FROM attendance a
                              WHERE %s AND a.attendance_date = l.date
                                AND a.login_time IS NOT NULL AND TRIM(a.login_time) <> '')
                """.formatted(same("a.employee_id", "l.employee_id")), LEAVE_TYPE, STATUS);
    }

    private boolean isWorkingDay(LocalDate day) {
        if (day.getDayOfWeek() == DayOfWeek.SATURDAY || day.getDayOfWeek() == DayOfWeek.SUNDAY) return false;
        Integer holidays = jdbc.queryForObject(
                "SELECT COUNT(*) FROM holidays WHERE holiday_date = ? AND COALESCE(restricted, 'No') <> 'Yes'",
                Integer.class, day.toString());
        return holidays == null || holidays == 0;
    }

    private static String same(String left, String right) {
        return SAME_ID.formatted(left, right);
    }
}
