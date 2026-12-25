package com.gennext.gnspider.attendance;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Every minute, punches out anyone who has been punched in for the configured hours (attendance.auto-punch-out-hours). */
@Configuration
@EnableScheduling
public class AutoPunchOutJob {
    private static final Logger log = LoggerFactory.getLogger(AutoPunchOutJob.class);
    private final AttendanceService attendance;

    public AutoPunchOutJob(AttendanceService attendance) {
        this.attendance = attendance;
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 60_000)
    public void run() {
        try {
            attendance.autoPunchOut();
        } catch (RuntimeException exception) {
            log.warn("Automatic punch-out skipped: {}", exception.getMessage());
        }
    }
}
