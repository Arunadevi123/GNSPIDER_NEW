package com.gennext.gnspider.pms;

import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** HR and Admin PMS (restricted to ADMIN and HR in SecurityConfig). */
@RestController
@RequestMapping("/api/pms/hr")
public class PmsHrController {
    private final PmsHrService service;

    public PmsHrController(PmsHrService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> overview(@RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.overview(cycle, year);
    }

    @PostMapping("/initiate")
    public Map<String, Object> initiate(@RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.initiate(cycle, year, body);
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(@RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"PMS-report.xlsx\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(service.export(cycle, year));
    }

    @PostMapping("/ai/calibration")
    public PmsAi.Calibration calibration(@RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.aiCalibration(cycle, year);
    }

    @PostMapping("/ai/report")
    public PmsAi.CycleReport report(@RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.aiReport(cycle, year);
    }

    @GetMapping("/{employeeId}/record")
    public Map<String, Object> prefill(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.prefill(auth.getName(), employeeId, cycle, year);
    }

    @PutMapping("/{employeeId}/record")
    public Map<String, Object> saveRecord(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.saveRecord(auth.getName(), employeeId, cycle, year, body);
    }

    @PostMapping("/{employeeId}/ai/invite")
    public PmsAi.InviteEmail invite(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.aiInvite(auth.getName(), employeeId, cycle, year, body);
    }

    @GetMapping("/{employeeId}/export")
    public ResponseEntity<byte[]> exportEmployee(@PathVariable String employeeId, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"PMS-" + employeeId.replaceAll("[^A-Za-z0-9-]", "") + ".xlsx\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(service.exportEmployee(employeeId, cycle, year));
    }

    @GetMapping("/{employeeId}")
    public Map<String, Object> member(@PathVariable String employeeId, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.member(employeeId, cycle, year);
    }

    @PutMapping("/{employeeId}/finalize")
    public Map<String, Object> finalize(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.finalize(auth.getName(), employeeId, cycle, year, body);
    }

    @PostMapping("/{employeeId}/ai/final")
    public PmsAi.FinalRecommendation aiFinal(@PathVariable String employeeId, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.aiFinal(employeeId, cycle, year);
    }
}
