package com.gennext.gnspider.pms;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.MessageCreateParams;
import java.time.Month;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Checks that need no database or AI key: cycle months match the old portal's labels, and the AI answer schemas build. */
class PmsOfflineTest {

    @Test
    void novemberCycleCoversNovToOct() {
        PmsService.Cycle cycle = new PmsService.Cycle(Month.NOVEMBER, 2025);
        List<String> months = cycle.months();
        assertEquals(12, months.size());
        assertEquals("Nov-24", months.get(0));
        assertEquals("Oct-25", months.get(11));
        assertEquals("November-2025", cycle.label());
    }

    @Test
    void aiSchemasBuild() {
        for (Class<?> type : List.of(PmsAi.MonthDraft.class, PmsAi.Polished.class, PmsAi.GoalPlan.class, PmsAi.SelfReview.class, PmsAi.ManagerBrief.class, PmsAi.ManagerSummary.class, PmsAi.Calibration.class, PmsAi.FinalRecommendation.class, PmsAi.InviteEmail.class, PmsAi.CycleReport.class)) {
            MessageCreateParams.builder().model("claude-opus-5-5").maxTokens(100).addUserMessage("x")
                    .outputConfig(type, BetaOutputConfig.Effort.LOW).build();
        }
        assertFalse(new PmsAi("", "claude-opus-5-5", "GenNext PLM").configured());
    }

    @Test
    void experienceSinceJoining() {
        assertEquals("", PmsHrService.experienceSince(""));
        assertFalse(PmsHrService.experienceSince("2020-01-15").isBlank());
    }
}
