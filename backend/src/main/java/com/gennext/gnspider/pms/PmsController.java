package com.gennext.gnspider.pms;

import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in employee's own appraisal. Every call works only on the caller's own records. */
@RestController
@RequestMapping("/api/pms/me")
public class PmsController {
    private final PmsService service;

    public PmsController(PmsService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> overview(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.overview(auth, cycle, year);
    }

    @PutMapping("/evaluation")
    public Map<String, Object> month(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year,
            @RequestBody Map<String, Object> body) {
        return service.saveMonth(auth, cycle, year, body);
    }

    @PutMapping("/goals")
    public Map<String, Object> goals(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year,
            @RequestBody Map<String, Object> body) {
        return service.saveGoals(auth, cycle, year, body);
    }

    @PutMapping("/rating")
    public Map<String, Object> rating(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year,
            @RequestBody Map<String, Object> body) {
        return service.saveRating(auth, cycle, year, body);
    }

    @PostMapping("/submit")
    public Map<String, Object> submit(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.submit(auth, cycle, year);
    }

    @PostMapping("/ai/month")
    public PmsAi.MonthDraft aiMonth(Authentication auth, @RequestBody Map<String, Object> body) {
        return service.aiDraftMonth(auth, String.valueOf(body.get("month")));
    }

    @PostMapping("/ai/polish")
    public PmsAi.Polished aiPolish(@RequestBody Map<String, Object> body) {
        return service.aiPolish(body);
    }

    @PostMapping("/ai/goals")
    public PmsAi.GoalPlan aiGoals(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.aiSuggestGoals(auth, cycle, year);
    }

    @PostMapping("/ai/self-review")
    public PmsAi.SelfReview aiSelfReview(Authentication auth, @RequestParam(required = false) String cycle, @RequestParam(required = false) Integer year) {
        return service.aiSelfReview(auth, cycle, year);
    }
}
