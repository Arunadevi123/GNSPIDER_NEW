package com.gennext.gnspider.auth;

import org.springframework.security.core.Authentication;

/**
 * The signed-in person's details that are already in their session, so a request does not ask the database again.
 * The database is far away (each query costs about 125 ms), so this saves a round trip on most requests.
 */
public final class CurrentUser {
    private CurrentUser() {}

    /** The signed-in person's display name from the session, or null when the session does not carry it. */
    public static String name(Authentication auth) {
        if (auth == null || !(auth.getPrincipal() instanceof PortalUserDetails details) || details.employee() == null) return null;
        String name = details.employee().getName();
        return name == null || name.isBlank() ? null : name.trim();
    }
}
