package com.gennext.gnspider.auth;

import com.gennext.gnspider.auth.AuthDtos.ApiError;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(BadCredentialsException.class)
    ResponseEntity<ApiError> badCredentials() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(new ApiError("INVALID_CREDENTIALS", "Invalid employee ID or password."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ApiError> responseStatus(ResponseStatusException exception) {
        HttpStatus status = HttpStatus.valueOf(exception.getStatusCode().value());
        String message = Objects.requireNonNullElse(exception.getReason(), "Request failed.");
        return ResponseEntity.status(status).body(new ApiError(status.name(), message));
    }

    /** Surface the database's own reason (e.g. a missing column) instead of a blank 500. */
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<ApiError> dataAccess(DataAccessException exception, HttpServletRequest request) {
        Throwable cause = exception.getMostSpecificCause();
        String detail = cause.getMessage() == null ? exception.getClass().getSimpleName() : cause.getMessage();
        log.warn("Database error on {} {}: {}", request.getMethod(), request.getRequestURI(), detail);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ApiError("DATABASE_ERROR", "Database error: " + detail));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiError> validation(MethodArgumentNotValidException exception) {
        String message = exception.getBindingResult().getFieldErrors().stream()
                .findFirst().map(error -> error.getDefaultMessage() == null ? "Invalid request." : error.getDefaultMessage())
                .orElse("Invalid request.");
        return ResponseEntity.badRequest().body(new ApiError("VALIDATION_ERROR", message));
    }

    /** Any other failure: one clear log line (with the cause) and the reason on screen, instead of a bare 500. */
    @ExceptionHandler(RuntimeException.class)
    ResponseEntity<ApiError> unexpected(RuntimeException exception, HttpServletRequest request) {
        if (exception instanceof org.springframework.security.access.AccessDeniedException denied) throw denied;
        if (exception instanceof org.springframework.security.core.AuthenticationException auth) throw auth;
        StackTraceElement where = exception.getStackTrace().length > 0 ? exception.getStackTrace()[0] : null;
        // One line, so the cause is never lost above a long stack trace.
        log.error("Request failed on {} {}: {} at {}", request.getMethod(), request.getRequestURI(), exception, where);
        log.debug("Stack trace", exception);
        String detail = exception.getMessage() == null ? exception.getClass().getSimpleName() : exception.getMessage();
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(new ApiError("SERVER_ERROR", "Server error: " + detail));
    }
}
