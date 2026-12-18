package com.gennext.gnspider.employee;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/employee-documents")
public class EmployeeDocumentController implements ApplicationRunner {
    private static final String RESUME = "RESUME";
    private static final String TEMPLATE = "RESUME_TEMPLATE";
    private static final String GLOBAL = "GLOBAL";
    private static final long MAX_FILE_SIZE = 50L * 1024 * 1024;
    private static final List<String> ALLOWED_EXTENSIONS = List.of("pdf", "doc", "docx");

    private final JdbcTemplate jdbc;

    public EmployeeDocumentController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS employee_documents (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    employee_id VARCHAR(100) NOT NULL,
                    document_type VARCHAR(32) NOT NULL,
                    file_name VARCHAR(255) NOT NULL,
                    content_type VARCHAR(160) NOT NULL,
                    file_data LONGBLOB NOT NULL,
                    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_employee_document_type (employee_id, document_type)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
    }

    @GetMapping("/resume")
    public ResponseEntity<Map<String, Object>> resumeMetadata(
            @RequestParam(required = false) String employeeId, Authentication auth) {
        String targetId = targetEmployeeId(employeeId, auth);
        return metadata(targetId, RESUME);
    }

    @PostMapping(value = "/resume", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadResume(@RequestParam("file") MultipartFile file,
            @RequestParam(required = false) String employeeId, Authentication auth) {
        String targetId = targetEmployeeId(employeeId, auth);
        store(targetId, RESUME, file);
        return metadataMap(targetId, RESUME);
    }

    @GetMapping("/resume/download")
    public ResponseEntity<byte[]> downloadResume(
            @RequestParam(required = false) String employeeId, Authentication auth) {
        return download(targetEmployeeId(employeeId, auth), RESUME);
    }

    @GetMapping("/template")
    public ResponseEntity<Map<String, Object>> templateMetadata(Authentication auth) {
        requireAuthenticated(auth);
        return metadata(GLOBAL, TEMPLATE);
    }

    @PostMapping(value = "/template", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadTemplate(@RequestParam("file") MultipartFile file, Authentication auth) {
        if (!hasRole(auth, "ROLE_ADMIN") && !hasRole(auth, "ROLE_HR")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only HR or admins can upload the resume template.");
        }
        store(GLOBAL, TEMPLATE, file);
        return metadataMap(GLOBAL, TEMPLATE);
    }

    @GetMapping("/template/download")
    public ResponseEntity<byte[]> downloadTemplate(Authentication auth) {
        requireAuthenticated(auth);
        return download(GLOBAL, TEMPLATE);
    }

    private ResponseEntity<Map<String, Object>> metadata(String employeeId, String type) {
        try {
            return ResponseEntity.ok(metadataMap(employeeId, type));
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            return ResponseEntity.noContent().build();
        }
    }

    private Map<String, Object> metadataMap(String employeeId, String type) {
        return jdbc.queryForMap("SELECT file_name AS fileName, content_type AS contentType, uploaded_at AS uploadedAt FROM employee_documents WHERE employee_id = ? AND document_type = ?", employeeId, type);
    }

    private ResponseEntity<byte[]> download(String employeeId, String type) {
        Map<String, Object> row;
        try {
            row = jdbc.queryForMap("SELECT file_name, content_type, file_data FROM employee_documents WHERE employee_id = ? AND document_type = ?", employeeId, type);
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No file has been uploaded yet.");
        }
        String fileName = String.valueOf(row.get("file_name"));
        String contentType = String.valueOf(row.get("content_type"));
        byte[] content = (byte[]) row.get("file_data");
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(contentType));
        headers.setContentLength(content.length);
        headers.setContentDisposition(ContentDisposition.attachment().filename(fileName, StandardCharsets.UTF_8).build());
        return new ResponseEntity<>(content, headers, HttpStatus.OK);
    }

    private void store(String employeeId, String type, MultipartFile file) {
        if (file == null || file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a file to upload.");
        if (file.getSize() > MAX_FILE_SIZE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Files must be 50 MB or smaller.");
        String originalName = StringUtils.cleanPath(file.getOriginalFilename() == null ? "" : file.getOriginalFilename());
        String extension = StringUtils.getFilenameExtension(originalName);
        if (extension == null || !ALLOWED_EXTENSIONS.contains(extension.toLowerCase())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Upload a PDF, DOC, or DOCX file.");
        }
        String contentType = file.getContentType();
        if (contentType == null || contentType.isBlank()) contentType = MediaType.APPLICATION_OCTET_STREAM_VALUE;
        try {
            jdbc.update("""
                    INSERT INTO employee_documents (employee_id, document_type, file_name, content_type, file_data)
                    VALUES (?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE file_name = VALUES(file_name), content_type = VALUES(content_type),
                        file_data = VALUES(file_data), uploaded_at = CURRENT_TIMESTAMP
                    """, employeeId, type, originalName, contentType, file.getBytes());
        } catch (java.io.IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to read the uploaded file.");
        }
    }

    private String targetEmployeeId(String requestedId, Authentication auth) {
        requireAuthenticated(auth);
        if (hasRole(auth, "ROLE_EMPLOYEE")) return auth.getName();
        if (!hasRole(auth, "ROLE_ADMIN") && !hasRole(auth, "ROLE_HR")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to access resumes.");
        }
        if (requestedId == null || requestedId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "An employee ID is required.");
        }
        return requestedId.trim();
    }

    private void requireAuthenticated(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }

    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().anyMatch(authority -> role.equals(authority.getAuthority()));
    }
}
