package com.gennext.gnspider.recruitment;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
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
import org.springframework.web.multipart.MultipartFile;

/** AI recruitment for HR and Admin (access is limited to those roles in SecurityConfig). */
@RestController
@RequestMapping("/api/recruitment")
public class RecruitmentController {
    private static final MediaType XLSX = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private final RecruitmentService service;

    public RecruitmentController(RecruitmentService service) {
        this.service = service;
    }

    @GetMapping("/config")
    public Map<String, Object> config(Authentication auth) { return service.config(auth); }

    @GetMapping("/jobs")
    public List<Map<String, Object>> jobs() { return service.jobs(); }

    @GetMapping("/candidates")
    public List<Map<String, Object>> candidates(@RequestParam(required = false) Long jobId) { return service.candidates(jobId); }

    @PostMapping(value = "/jobs/{jobId}/resumes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<Map<String, Object>> upload(@PathVariable long jobId, @RequestParam("files") List<MultipartFile> files, Authentication auth) {
        return service.upload(jobId, files, auth);
    }

    @PostMapping("/jobs/{jobId}/accept-ai")
    public Map<String, Object> acceptAi(@PathVariable long jobId, Authentication auth) { return service.acceptAi(jobId, auth); }

    @PostMapping("/candidates/decision")
    public List<Map<String, Object>> decide(@RequestBody Map<String, Object> body, Authentication auth) {
        List<Long> ids = body.get("ids") instanceof List<?> list ? list.stream().map(v -> Long.valueOf(String.valueOf(v))).toList() : List.of();
        return service.decide(ids, String.valueOf(body.get("decision")), body.get("note") == null ? null : String.valueOf(body.get("note")), auth);
    }

    @PostMapping("/candidates/{id}/rescreen")
    public Map<String, Object> rescreen(@PathVariable long id) { return service.rescreen(id); }

    @PutMapping("/candidates/{id}/contact")
    public Map<String, Object> contact(@PathVariable long id, @RequestBody Map<String, Object> body) { return service.updateContact(id, body); }

    @GetMapping("/candidates/{id}/resume")
    public ResponseEntity<byte[]> resume(@PathVariable long id) {
        Map<String, Object> file = service.resume(id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(String.valueOf(file.get("name")), StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.parseMediaType(String.valueOf(file.get("type"))))
                .body((byte[]) file.get("data"));
    }

    @DeleteMapping("/candidates/{id}")
    public Map<String, Object> delete(@PathVariable long id) {
        service.delete(id);
        return Map.of("deleted", id);
    }

    @GetMapping("/candidates/{id}/emails")
    public List<Map<String, Object>> emails(@PathVariable long id) { return service.emails(id); }

    @PostMapping("/candidates/{id}/interviews")
    public Map<String, Object> schedule(@PathVariable long id, @RequestBody Map<String, Object> body, Authentication auth) { return service.schedule(id, body, auth); }

    @PutMapping("/interviews/{id}")
    public Map<String, Object> reschedule(@PathVariable long id, @RequestBody Map<String, Object> body) { return service.reschedule(id, body); }

    @PostMapping("/interviews/{id}/draft-invite")
    public Map<String, Object> draft(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body, Authentication auth) {
        return service.draftInvite(id, body == null || body.get("note") == null ? null : String.valueOf(body.get("note")), auth);
    }

    @PostMapping("/interviews/{id}/send-invite")
    public Map<String, Object> send(@PathVariable long id, @RequestBody Map<String, Object> body, Authentication auth) { return service.sendInvite(id, body, auth); }

    @PutMapping("/interviews/{id}/result")
    public Map<String, Object> result(@PathVariable long id, @RequestBody Map<String, Object> body, Authentication auth) { return service.recordResult(id, body, auth); }

    @GetMapping("/export/screening")
    public ResponseEntity<byte[]> screening(@RequestParam(required = false) Long jobId) {
        return xlsx(service.screeningReport(jobId), "screening-results");
    }

    @GetMapping("/export/interviews")
    public ResponseEntity<byte[]> interviews(@RequestParam(required = false) Long jobId) {
        return xlsx(service.interviewReport(jobId), "interview-report");
    }

    private static ResponseEntity<byte[]> xlsx(byte[] data, String name) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name + "-" + LocalDate.now() + ".xlsx").build().toString())
                .contentType(XLSX)
                .body(data);
    }
}
