package com.gennext.gnspider.notification;

import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
    private final NotificationService service;

    public NotificationController(NotificationService service) { this.service = service; }

    /** The header bell: approvals, reminders and messages for the signed-in person. */
    @GetMapping
    public Map<String, Object> feed(Authentication auth) { return service.feed(auth); }
}
