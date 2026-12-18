package com.gennext.gnspider.workforce;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/workforce/dsr")
public class DsrTimesheetExportController {
    private static final String XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final DateTimeFormatter MONTH_LABEL = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);

    private final JdbcTemplate jdbc;

    public DsrTimesheetExportController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/timesheet/months")
    public List<Map<String, Object>> timesheetMonths(Authentication auth) {
        requireWorkforceUser(auth);
        boolean admin = isAdmin(auth);
        String employeeScope = admin ? "" : " WHERE TRIM(r.employee_id) = TRIM(?)";
        String sql = """
                SELECT DATE_FORMAT(r.date, '%Y-%m') AS month,
                       COUNT(*) AS entryCount,
                       SUM(CASE WHEN LOWER(TRIM(COALESCE(r.status, ''))) LIKE 'approved%' THEN 1 ELSE 0 END) AS approvedCount
                FROM daily_status_report r
                """ + employeeScope + " GROUP BY DATE_FORMAT(r.date, '%Y-%m') ORDER BY month DESC";
        return admin ? jdbc.queryForList(sql) : jdbc.queryForList(sql, auth.getName());
    }

    @GetMapping(value = "/timesheet", produces = XLSX_MEDIA_TYPE)
    public ResponseEntity<byte[]> exportTimesheet(@RequestParam String month, Authentication auth) {
        requireWorkforceUser(auth);
        if (month == null || !month.matches("\\d{4}-\\d{2}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Month must use YYYY-MM format.");
        }
        YearMonth selectedMonth;
        try {
            selectedMonth = YearMonth.parse(month);
        } catch (RuntimeException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid month.");
        }

        boolean admin = isAdmin(auth);
        String employeeScope = admin ? "" : " AND TRIM(r.employee_id) = TRIM(?)";
        String sql = """
                SELECT r.id, r.employee_id AS employeeId, CAST(r.date AS CHAR) AS reportDate,
                       r.employee_name AS employeeName,
                       r.project AS projectName, r.project_task AS activity,
                       r.project_task_summry AS activitySummary, r.work_hours AS workHours,
                       r.status, r.reporting_manager AS reportingManager,
                       COALESCE((SELECT p.project_id FROM projects p
                                 WHERE LOWER(TRIM(p.project_name)) = LOWER(TRIM(r.project))
                                 ORDER BY p.id DESC LIMIT 1), '') AS projectCode
                FROM daily_status_report r
                WHERE DATE_FORMAT(r.date, '%Y-%m') = ?
                """ + employeeScope + " ORDER BY r.date, r.id";
        List<Map<String, Object>> records = admin
                ? jdbc.queryForList(sql, month)
                : jdbc.queryForList(sql, month, auth.getName());
        if (records.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "There are no DSR entries for the selected month.");
        }
        long notApproved = records.stream().filter(row -> !isApproved(row.get("status"))).count();
        if (notApproved > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Timesheet export is available only after the reporting manager approves every DSR entry for this month.");
        }

        byte[] workbook = createWorkbook(records, selectedMonth);

        String filename = admin ? "timesheets-" + month + ".xlsx"
                : "timesheet-" + safeFilename(auth.getName()) + "-" + month + ".xlsx";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(XLSX_MEDIA_TYPE));
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename).build());
        headers.setContentLength(workbook.length);
        return ResponseEntity.ok().headers(headers).body(workbook);
    }

    private byte[] createWorkbook(List<Map<String, Object>> records, YearMonth month) {
        Map<String, List<Map<String, Object>>> employees = new LinkedHashMap<>();
        for (Map<String, Object> record : records) {
            String employeeId = string(record.get("employeeId"));
            String employeeName = string(record.get("employeeName"));
            String key = employeeId.isBlank() ? employeeName : employeeId;
            if (key.isBlank()) key = "employee";
            employees.computeIfAbsent(key, ignored -> new ArrayList<>()).add(record);
        }

        Map<String, String> files = new LinkedHashMap<>();
        StringBuilder contentTypes = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
                + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
                + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
                + "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>"
                + "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>");
        StringBuilder workbookSheets = new StringBuilder();
        StringBuilder workbookRelationships = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">");
        Set<String> usedSheetNames = new LinkedHashSet<>();
        int sheetIndex = 0;
        for (Map.Entry<String, List<Map<String, Object>>> entry : employees.entrySet()) {
            sheetIndex++;
            List<Map<String, Object>> employeeRecords = entry.getValue();
            String employeeName = employeeRecords.stream().map(row -> string(row.get("employeeName")))
                    .filter(value -> !value.isBlank() && !value.equalsIgnoreCase("employee")
                            && !value.equalsIgnoreCase("undefined"))
                    .findFirst().orElse(entry.getKey());
            String managerName = employeeRecords.stream().map(row -> string(row.get("reportingManager")))
                    .filter(value -> !value.isBlank()).findFirst().orElse("");
            String sheetName = uniqueSheetName(employeeName, usedSheetNames);
            String relationshipId = "rId" + sheetIndex;
            String sheetPath = "xl/worksheets/sheet" + sheetIndex + ".xml";
            workbookSheets.append("<sheet name=\"").append(xml(sheetName)).append("\" sheetId=\"")
                    .append(sheetIndex).append("\" r:id=\"").append(relationshipId).append("\"/>");
            workbookRelationships.append("<Relationship Id=\"").append(relationshipId)
                    .append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet")
                    .append(sheetIndex).append(".xml\"/>");
            contentTypes.append("<Override PartName=\"/xl/worksheets/sheet").append(sheetIndex)
                    .append(".xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>");
            files.put(sheetPath, createWorksheet(employeeRecords, employeeName, managerName, month));
        }
        String stylesRelationshipId = "rId" + (sheetIndex + 1);
        workbookRelationships.append("<Relationship Id=\"").append(stylesRelationshipId)
                .append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
        contentTypes.append("</Types>");

        files.put("[Content_Types].xml", contentTypes.toString());
        files.put("_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
        files.put("xl/workbook.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">"
                + "<sheets>" + workbookSheets + "</sheets></workbook>");
        files.put("xl/_rels/workbook.xml.rels", workbookRelationships.toString());
        files.put("xl/styles.xml", styles());
        try (ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                ZipOutputStream zip = new ZipOutputStream(buffer, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, String> file : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(file.getKey()));
                zip.write(file.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
            zip.finish();
            return buffer.toByteArray();
        } catch (IOException exception) {
            throw new IllegalStateException("Unable to generate the timesheet workbook.", exception);
        }
    }

    private String createWorksheet(List<Map<String, Object>> records, String employeeName,
            String managerName, YearMonth month) {
        Map<LocalDate, List<Map<String, Object>>> byDate = new HashMap<>();
        for (Map<String, Object> record : records) {
            LocalDate date = LocalDate.parse(string(record.get("reportDate")).substring(0, 10));
            byDate.computeIfAbsent(date, ignored -> new ArrayList<>()).add(record);
        }

        double totalHours = 0;
        for (Map<String, Object> record : records) totalHours += hours(record.get("workHours"));
        int weekendCount = 0;
        for (int day = 1; day <= month.lengthOfMonth(); day++) {
            LocalDate date = month.atDay(day);
            if (date.getDayOfWeek().getValue() >= 6) weekendCount++;
        }

        StringBuilder rows = new StringBuilder();
        rows.append("<row r=\"1\" ht=\"36\" customHeight=\"1\">")
                .append(cell("A1", "GNSpider", 1)).append(cell("B1", "Monthly Timesheet", 2))
                .append(cell("F1", "GenNext", 3)).append("</row>");
        rows.append("<row r=\"2\" ht=\"36\" customHeight=\"1\">")
                .append(cell("A2", employeeName, 4)).append(cell("B2", managerName, 4))
                .append(cell("F2", MONTH_LABEL.format(month), 4)).append("</row>");
        rows.append("<row r=\"3\" ht=\"20\" customHeight=\"1\">")
                .append(cell("A3", "Total Work Hours: " + number(totalHours) + " HRS", 5))
                .append(cell("B3", "Casual Leaves: 0", 5)).append(cell("C3", "Sick Leaves: 0", 5))
                .append(cell("D3", "Non Paid Leaves: 0", 5)).append(cell("E3", "Holidays: 0", 5))
                .append(cell("F3", "Weekends: " + weekendCount, 5)).append("</row>");
        rows.append("<row r=\"4\">").append(cell("A4", "", 6)).append("</row>");
        rows.append("<row r=\"5\" ht=\"26\" customHeight=\"1\">");
        String[] headings = { "Date", "Project Code", "Project Name", "Activity", "Activity Summary", "Work Hours" };
        for (int column = 0; column < headings.length; column++) rows.append(cell(col(column) + "5", headings[column], 7));
        rows.append("</row>");

        List<String> merges = new ArrayList<>();
        merges.add("<mergeCell ref=\"B1:E1\"/>");
        merges.add("<mergeCell ref=\"A4:F4\"/>");
        for (int day = 1; day <= month.lengthOfMonth(); day++) {
            LocalDate date = month.atDay(day);
            int rowNum = day + 5;
            List<Map<String, Object>> daily = byDate.getOrDefault(date, List.of());
            rows.append("<row r=\"").append(rowNum).append("\">");
            boolean weekend = date.getDayOfWeek().getValue() >= 6 && daily.isEmpty();
            rows.append(cell("A" + rowNum, date.toString(), weekend ? 10 : 8));
            if (weekend) {
                rows.append(cell("B" + rowNum, "Weekend", 11));
                merges.add("<mergeCell ref=\"B" + rowNum + ":F" + rowNum + "\"/>");
            } else {
                String projectCodes = joinDistinct(daily, "projectCode", ", ");
                String projectNames = joinDistinct(daily, "projectName", "; ");
                String activities = joinDistinct(daily, "activity", "; ");
                String summaries = joinDistinct(daily, "activitySummary", "\n");
                double dayHours = daily.stream().mapToDouble(record -> hours(record.get("workHours"))).sum();
                rows.append(cell("B" + rowNum, projectCodes, 8))
                        .append(cell("C" + rowNum, projectNames, 8))
                        .append(cell("D" + rowNum, activities, 8))
                        .append(cell("E" + rowNum, summaries, 8))
                        .append(numberCell("F" + rowNum, dayHours == 0 ? "" : number(dayHours), 9));
            }
            rows.append("</row>");
        }

        String worksheet = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
                + "<sheetViews><sheetView workbookViewId=\"0\" showGridLines=\"0\"/></sheetViews>"
                + "<sheetFormatPr defaultRowHeight=\"15\"/><cols>"
                + "<col min=\"1\" max=\"1\" width=\"22\" customWidth=\"1\"/>"
                + "<col min=\"2\" max=\"3\" width=\"16\" customWidth=\"1\"/>"
                + "<col min=\"4\" max=\"4\" width=\"20\" customWidth=\"1\"/>"
                + "<col min=\"5\" max=\"5\" width=\"40\" customWidth=\"1\"/>"
                + "<col min=\"6\" max=\"6\" width=\"20\" customWidth=\"1\"/></cols>"
                + "<sheetData>" + rows + "</sheetData><mergeCells count=\"" + merges.size() + "\">"
                + String.join("", merges) + "</mergeCells></worksheet>";

        return worksheet;
    }

    private static String styles() {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
                + "<fonts count=\"5\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font>"
                + "<font><b/><sz val=\"16\"/><color rgb=\"FF000000\"/></font><font><b/><sz val=\"14\"/></font>"
                + "<font><b/><sz val=\"18\"/><color rgb=\"FF000000\"/></font><font><b/></font></fonts>"
                + "<fills count=\"6\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill>"
                + "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFADD8E6\"/></patternFill></fill>"
                + "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFFFE4B5\"/></patternFill></fill>"
                + "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF33CCFF\"/></patternFill></fill>"
                + "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFFFFDD0\"/></patternFill></fill></fills>"
                + "<borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border>"
                + "<border><left style=\"thin\"/><right style=\"thin\"/><top style=\"thin\"/><bottom style=\"thin\"/><diagonal/></border></borders>"
                + "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
                + "<cellXfs count=\"12\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/>"
                + "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"2\" fillId=\"2\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"3\" fillId=\"2\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"4\" fillId=\"0\" borderId=\"1\" applyFont=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"left\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"4\" fillId=\"3\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"left\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"4\" fillId=\"4\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"left\" vertical=\"center\" wrapText=\"1\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"left\" vertical=\"center\" wrapText=\"1\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"4\" fillId=\"5\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"left\" vertical=\"center\"/></xf>"
                + "<xf numFmtId=\"0\" fontId=\"4\" fillId=\"5\" borderId=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf></cellXfs></styleSheet>";
    }

    private static String cell(String ref, String value, int style) {
        return "<c r=\"" + ref + "\" s=\"" + style + "\" t=\"inlineStr\"><is><t xml:space=\"preserve\">"
                + xml(value) + "</t></is></c>";
    }

    private static String numberCell(String ref, String value, int style) {
        if (value == null || value.isBlank()) return cell(ref, "", style);
        return "<c r=\"" + ref + "\" s=\"" + style + "\"><v>" + xml(value) + "</v></c>";
    }

    private static String col(int zeroBased) {
        return String.valueOf((char) ('A' + zeroBased));
    }

    private static String joinDistinct(List<Map<String, Object>> records, String key, String separator) {
        Set<String> values = new LinkedHashSet<>();
        for (Map<String, Object> record : records) {
            String value = string(record.get(key));
            if (!value.isBlank()) values.add(value);
        }
        return String.join(separator, values);
    }

    private static double hours(Object value) {
        try {
            return value instanceof Number number ? number.doubleValue() : Double.parseDouble(string(value));
        } catch (NumberFormatException exception) {
            return 0;
        }
    }

    private static String number(double value) {
        return BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }

    private static boolean isApproved(Object status) {
        return string(status).toLowerCase(Locale.ROOT).startsWith("approved");
    }

    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private static String safeFilename(String value) {
        String safe = value.replaceAll("[^A-Za-z0-9._-]", "_");
        return safe.isBlank() ? "employee" : safe;
    }

    private static String uniqueSheetName(String value, Set<String> usedNames) {
        String base = value.replaceAll("[\\\\/?*\\[\\]:]", " ").trim();
        if (base.isBlank()) base = "Timesheet";
        base = base.substring(0, Math.min(31, base.length()));
        String candidate = base;
        int suffix = 2;
        while (sheetNameExists(usedNames, candidate)) {
            String ending = " (" + suffix++ + ")";
            candidate = base.substring(0, Math.min(base.length(), 31 - ending.length())) + ending;
        }
        usedNames.add(candidate);
        return candidate;
    }

    private static boolean sheetNameExists(Set<String> names, String candidate) {
        for (String name : names) if (name.equalsIgnoreCase(candidate)) return true;
        return false;
    }

    private static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"));
    }

    private static String xml(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }

    private static void requireWorkforceUser(Authentication auth) {
        boolean allowed = auth != null && auth.isAuthenticated() && auth.getAuthorities().stream()
                .map(authority -> authority.getAuthority())
                .anyMatch(role -> role.equals("ROLE_EMPLOYEE") || role.equals("ROLE_MANAGER")
                        || role.equals("ROLE_TEAM_MANAGER") || role.equals("ROLE_PROJECT_MANAGER")
                        || role.equals("ROLE_ADMIN"));
        if (!allowed) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Sign in with an employee, manager, or administrator account to export your own timesheet.");
        }
    }
}
