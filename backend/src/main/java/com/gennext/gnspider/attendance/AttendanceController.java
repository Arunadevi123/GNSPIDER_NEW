package com.gennext.gnspider.attendance;

import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Attendance module API. Role rules are enforced in {@link AttendanceService}:
 * employees see their own data, managers their team, Admin / HR everyone; the master is admin-only.
 */
@RestController
@RequestMapping("/api/attendance")
public class AttendanceController {
    private final AttendanceService service;
    private final ReverseGeocoder geocoder;
    private final String companyName;
    private final String companyFounded;

    public AttendanceController(AttendanceService service, ReverseGeocoder geocoder, @Value("${company.name:GenNext PLM}") String companyName,
            @Value("${company.founded-date:}") String companyFounded) {
        this.service = service;
        this.geocoder = geocoder;
        this.companyName = companyName;
        this.companyFounded = companyFounded;
    }

    /** Birthdays, work anniversaries and the company anniversary for the dashboard and the login celebration. */
    @GetMapping("/celebrations")
    public Map<String, Object> celebrations(Authentication auth) { return service.celebrations(auth, companyName, companyFounded); }

    @GetMapping("/settings")
    public Map<String, Object> settings() { return service.settings(); }

    @GetMapping("/me")
    public Map<String, Object> me(Authentication auth, @RequestParam(required = false) String month) { return service.myAttendance(auth, month); }

    @PostMapping("/punch-in")
    public Map<String, Object> punchIn(Authentication auth, @RequestBody Map<String, Object> body) {
        // Looked up before the punch itself, so a slow map service never holds up other employees' punches.
        return service.punchIn(auth, body, geocoder.lookup(AttendanceService.gps(body.get("gps"))));
    }

    /** Readable address for a recorded device position, for punches saved before addresses were stored. */
    @GetMapping("/address")
    public Map<String, Object> address(@RequestParam String gps) {
        String address = geocoder.lookup(AttendanceService.gps(gps));
        return address == null ? Map.of() : Map.of("address", address);
    }

    @PostMapping("/punch-out")
    public Map<String, Object> punchOut(Authentication auth, @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> safe = body == null ? Map.of() : body;
        return service.punchOut(auth, safe, geocoder.lookup(AttendanceService.gps(safe.get("gps"))));
    }

    @GetMapping("/requests")
    public List<Map<String, Object>> requests(Authentication auth) { return service.requests(auth); }

    @PostMapping("/requests")
    public Map<String, Object> createRequest(Authentication auth, @RequestBody Map<String, Object> body) { return service.createRequest(auth, body); }

    @PutMapping("/requests/{id}/decision")
    public Map<String, Object> decide(Authentication auth, @PathVariable int id, @RequestBody Map<String, Object> body) { return service.decideRequest(auth, id, body); }

    @GetMapping("/tracker")
    public Map<String, Object> tracker(Authentication auth, @RequestParam(required = false) String date) { return service.tracker(auth, date); }

    @GetMapping("/summary")
    public Map<String, Object> summary(Authentication auth, @RequestParam(required = false) String month) { return service.summary(auth, month); }

    @GetMapping("/summary/export")
    public ResponseEntity<byte[]> exportSummary(Authentication auth, @RequestParam(required = false) String month) {
        byte[] workbook = service.summaryWorkbook(auth, month);
        String name = "attendance-summary-" + (month == null || month.isBlank() ? AttendanceService.today().toString().substring(0, 7) : month) + ".xlsx";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        headers.setContentDisposition(ContentDisposition.attachment().filename(name).build());
        return ResponseEntity.ok().headers(headers).body(workbook);
    }

    @GetMapping("/employees")
    public List<Map<String, Object>> employees(Authentication auth) { return service.employees(auth); }

    @GetMapping("/records")
    public List<Map<String, Object>> records(Authentication auth, @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) String employeeId) {
        return service.records(auth, from, to, employeeId);
    }

    @PostMapping("/records")
    public Map<String, Object> addRecord(Authentication auth, @RequestBody Map<String, Object> body) { return service.saveRecord(auth, null, body); }

    @PutMapping("/records/{id}")
    public Map<String, Object> updateRecord(Authentication auth, @PathVariable int id, @RequestBody Map<String, Object> body) { return service.saveRecord(auth, id, body); }

    @DeleteMapping("/records/{id}")
    public Map<String, Object> deleteRecord(Authentication auth, @PathVariable int id) {
        service.deleteRecord(auth, id);
        return Map.of("deleted", id);
    }
}
