package com.gennext.gnspider.employee;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/holidays")
public class HolidayController {
    private final JdbcTemplate jdbc;

    public HolidayController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public List<Map<String, Object>> list(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) String region) {
        StringBuilder sql = new StringBuilder("""
                SELECT id,
                       DATE_FORMAT(holiday_date, '%Y-%m-%d') AS date,
                       COALESCE(NULLIF(holiday_day, ''), DATE_FORMAT(holiday_date, '%W')) AS day,
                       COALESCE(name, '') AS name,
                       COALESCE(restricted, 'No') AS restricted,
                       COALESCE(region, '') AS region
                FROM holidays
                WHERE holiday_date IS NOT NULL
                """);
        List<Object> parameters = new ArrayList<>();
        if (year != null) {
            sql.append(" AND YEAR(holiday_date) = ?");
            parameters.add(year);
        }
        if (region != null && !region.isBlank()) {
            String normalized = region.trim().toLowerCase();
            if (normalized.equals("india south")) {
                sql.append(" AND LOWER(TRIM(region)) IN ('india-south', 'india south', 'national')");
            } else if (normalized.equals("india north/west")) {
                sql.append(" AND LOWER(TRIM(region)) IN ('india north/west', 'india north-west', 'national')");
            } else {
                sql.append(" AND LOWER(TRIM(region)) = ?");
                parameters.add(normalized);
            }
        }
        sql.append(" ORDER BY holiday_date, name");
        return jdbc.queryForList(sql.toString(), parameters.toArray());
    }
}
