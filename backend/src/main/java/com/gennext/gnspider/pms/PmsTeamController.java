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

/** The reporting manager's PMS view. Every call is limited to the caller's own direct reports. */
@RestController
@RequestMapping("/api/pms/team")
public class PmsTeamController {
    private final PmsTeamService service;

    public PmsTeamController(PmsTeamService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> team(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.team(auth, cycle, year);
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        String name = "Team-PMS-" + (cycle == null ? "" : cycle + "-") + (year == null ? "" : year) + ".xlsx";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name.replace("-.xlsx", ".xlsx") + "\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(service.export(auth, cycle, year));
    }

    @GetMapping("/{employeeId}")
    public Map<String, Object> member(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year) {
        return service.member(auth, employeeId, cycle, year);
    }

    @PutMapping("/{employeeId}/review")
    public Map<String, Object> review(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.saveReview(auth, employeeId, cycle, year, body);
    }

    @PostMapping("/{employeeId}/ai/brief")
    public PmsAi.ManagerBrief brief(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year) {
        return service.aiBrief(auth, employeeId, cycle, year);
    }

    @PostMapping("/{employeeId}/ai/summary")
    public PmsAi.ManagerSummary summary(Authentication auth, @PathVariable String employeeId, @RequestParam(required = false) String cycle,
            @RequestParam(required = false) Integer year, @RequestBody Map<String, Object> body) {
        return service.aiSummary(auth, employeeId, cycle, year, body);
    }
}
