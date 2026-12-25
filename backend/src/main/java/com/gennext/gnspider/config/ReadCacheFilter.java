package com.gennext.gnspider.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

/**
 * Answers repeated reads from memory for a short time. The database is far away (about 125 ms a query), so pages that
 * ask for the same lists again (moving between pages, the dashboard, the notification bell) come back at once.
 *
 * Safe by design:
 * - Each entry belongs to one signed-in person and their active role, so nobody sees another person's data.
 * - Any change made through the API (POST, PUT, PATCH, DELETE) empties the whole cache, so a save is seen at once.
 * - Entries live only app.read-cache.ttl-seconds (default 30), which bounds changes made outside the API.
 * - Only successful JSON GETs on the listed paths are kept; file downloads and everything else pass straight through.
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE - 10)
public class ReadCacheFilter extends OncePerRequestFilter {
    private record Entry(byte[] body, String contentType, long version, long expiresAt) {}

    /** Read endpoints whose answers can be reused for a few seconds (prefix match on the path). */
    private static final List<String> CACHED = List.of(
            "/api/notifications", "/api/attendance/celebrations", "/api/holidays", "/api/activity-feed", "/api/popups",
            "/api/project-tasks", "/api/projects", "/api/workforce/", "/api/employee-details/directory", "/api/employees",
            "/api/attendance/me", "/api/attendance/settings", "/api/reporting-structure", "/api/announcements");
    /** Never cached: session, files and exports. */
    private static final List<String> NEVER = List.of("/api/auth/", "/timesheet", "/download", "/export", "/files", "/excel", "/address");
    private static final int MAX_ENTRIES = 2000;

    private final Map<String, Entry> cache = new ConcurrentHashMap<>();
    private final AtomicLong version = new AtomicLong();
    private final long ttlMs;

    public ReadCacheFilter(@Value("${app.read-cache.ttl-seconds:30}") long ttlSeconds) {
        this.ttlMs = Math.max(0, ttlSeconds) * 1000;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        String method = request.getMethod();
        if (!"GET".equals(method)) {
            try {
                chain.doFilter(request, response);
            } finally {
                // Something may have changed: forget every saved answer.
                if (!"OPTIONS".equals(method) && !"HEAD".equals(method)) clear();
            }
            return;
        }
        String key = ttlMs == 0 ? null : key(request);
        if (key == null) {
            chain.doFilter(request, response);
            return;
        }
        long now = System.currentTimeMillis();
        Entry hit = cache.get(key);
        if (hit != null && hit.version() == version.get() && hit.expiresAt() > now) {
            response.setStatus(HttpServletResponse.SC_OK);
            response.setContentType(hit.contentType());
            response.setHeader("X-Read-Cache", "hit");
            response.setContentLength(hit.body().length);
            response.getOutputStream().write(hit.body());
            return;
        }
        long startedAt = version.get();
        ContentCachingResponseWrapper wrapper = new ContentCachingResponseWrapper(response);
        try {
            chain.doFilter(request, wrapper);
            String type = wrapper.getContentType();
            // Keep it only if nothing was saved while it was being read.
            if (wrapper.getStatus() == HttpServletResponse.SC_OK && type != null && type.contains("json") && startedAt == version.get()) {
                if (cache.size() >= MAX_ENTRIES) cache.clear();
                cache.put(key, new Entry(wrapper.getContentAsByteArray(), type, startedAt, now + ttlMs));
            }
        } finally {
            wrapper.copyBodyToResponse();
        }
    }

    /** Person + active role + address, or null when this request is not cached. */
    private String key(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (CACHED.stream().noneMatch(path::startsWith) || NEVER.stream().anyMatch(path::contains)) return null;
        // The client can ask for a fresh answer.
        if ("no-cache".equalsIgnoreCase(request.getHeader("Cache-Control"))) return null;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null || "anonymousUser".equals(auth.getName())) return null;
        String roles = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).sorted().collect(Collectors.joining(","));
        String query = request.getQueryString();
        return auth.getName() + "|" + roles + "|" + path + (query == null ? "" : "?" + query);
    }

    /** Empties the cache (any write through the API calls this). */
    public void clear() {
        version.incrementAndGet();
        cache.clear();
    }
}
