package com.gennext.gnspider.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Logs API calls slower than app.slow-request-ms (default 1500 ms) so slow pages can be found and fixed. */
@Component
public class SlowRequestLogFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(SlowRequestLogFilter.class);
    private final long thresholdMs;

    public SlowRequestLogFilter(@Value("${app.slow-request-ms:1500}") long thresholdMs) {
        this.thresholdMs = thresholdMs;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        long start = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            long ms = (System.nanoTime() - start) / 1_000_000;
            if (ms >= thresholdMs && request.getRequestURI().startsWith("/api/")) {
                log.warn("Slow API {} {} took {} ms (status {})", request.getMethod(), request.getRequestURI(), ms, response.getStatus());
            }
        }
    }
}
