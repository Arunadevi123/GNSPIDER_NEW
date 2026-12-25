package com.gennext.gnspider.pms;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * AI help for the employee's own appraisal. Every answer is a draft the employee reviews and edits before saving;
 * nothing is saved or submitted by the AI. Uses the same Anthropic key as recruitment (ANTHROPIC_API_KEY).
 */
@Component
public class PmsAi {

    public record ProjectEntry(
            @JsonPropertyDescription("Project name exactly as it appears in the work log") String projectName,
            @JsonPropertyDescription("Customer name if the work log shows it, otherwise empty") String customerName,
            @JsonPropertyDescription("2-4 concise bullet-style sentences of concrete achievements, each starting with '- '") String achievements,
            @JsonPropertyDescription("Yes, No, or empty when unknown") String billing) {}

    public record MonthDraft(@JsonPropertyDescription("At most 3 projects, the ones with the most work first") List<ProjectEntry> projects) {}

    public record Polished(@JsonPropertyDescription("The improved text") String text) {}

    public record Goal(
            @JsonPropertyDescription("Goal as 'Short title: one or two sentences saying what will be done and how success is measured'") String description,
            @JsonPropertyDescription("Exactly one of: 2 Months, 4 Months, 6 Months, 8 Months, 10 Months, 12 Months") String timeline) {}

    public record GoalPlan(
            @JsonPropertyDescription("Exactly 3 personal growth goals") List<Goal> personalGoals,
            @JsonPropertyDescription("Exactly 3 goals that help the organisation and the employee's projects") List<Goal> organizationGoals) {}

    public record CompetencyRating(
            @JsonPropertyDescription("Competency key exactly as given") String competency,
            @JsonPropertyDescription("Suggested rating from 1 (needs improvement) to 10 (outstanding)") int rating,
            @JsonPropertyDescription("One short sentence of evidence from the employee's own records") String reason) {}

    public record SelfReview(
            @JsonPropertyDescription("First-person self-review of 120-200 words: key contributions, growth, and focus for next year") String review,
            @JsonPropertyDescription("One suggestion for each competency given") List<CompetencyRating> ratings) {}

    public record ManagerBrief(
            @JsonPropertyDescription("2-3 sentence factual snapshot of the employee's year from the records") String snapshot,
            @JsonPropertyDescription("3-5 strengths, each with the concrete evidence (month/project) behind it") List<String> strengths,
            @JsonPropertyDescription("2-4 growth areas, phrased constructively, each tied to evidence or to missing evidence") List<String> growthAreas,
            @JsonPropertyDescription("One suggestion for each competency given") List<CompetencyRating> suggestedRatings,
            @JsonPropertyDescription("Where the employee's self-ratings look higher or lower than the records support, and where evidence is too thin to judge") String selfVsEvidence,
            @JsonPropertyDescription("3-4 open questions the manager could ask in the appraisal conversation") List<String> conversationQuestions) {}

    public record ManagerSummary(@JsonPropertyDescription("The manager's summary, 120-200 words") String summary) {}

    public record Insight(
            @JsonPropertyDescription("Short title") String title,
            @JsonPropertyDescription("1-3 sentences with the numbers behind it") String detail,
            @JsonPropertyDescription("info, watch or action") String level,
            @JsonPropertyDescription("Names of the employees or managers concerned, if any") List<String> people) {}

    public record Calibration(
            @JsonPropertyDescription("One-sentence headline about this cycle") String headline,
            @JsonPropertyDescription("4-8 insights: rating spread, managers who rate much higher or lower than others, big self vs manager gaps, designation changes that do not match ratings, stalled progress") List<Insight> insights,
            @JsonPropertyDescription("3-5 concrete next steps for HR") List<String> nextSteps) {}

    public record FinalRecommendation(
            @JsonPropertyDescription("Suggested final rating on the 1-10 scale, one decimal") double finalRating,
            @JsonPropertyDescription("Yes or No") String designationChange,
            @JsonPropertyDescription("Yes or No") String levelChange,
            @JsonPropertyDescription("3-5 sentences explaining the recommendation from the evidence") String rationale,
            @JsonPropertyDescription("Points HR should double-check before closing, e.g. inconsistencies") List<String> checks) {}

    public record InviteEmail(@JsonPropertyDescription("Email subject") String subject,
            @JsonPropertyDescription("Plain-text email body, 120-200 words, ending with the HR sender's name") String body) {}

    public record CycleReport(
            @JsonPropertyDescription("Executive summary for leadership, 4-6 sentences with numbers") String executiveSummary,
            @JsonPropertyDescription("3-5 highlights") List<String> highlights,
            @JsonPropertyDescription("2-4 risks or open items") List<String> risks,
            @JsonPropertyDescription("3-5 recommendations for the next cycle") List<String> recommendations) {}

    private static final String STYLE = """
            You help an employee of %s write their own annual performance appraisal.
            Write in clear, professional Indian corporate English, in the first person where it is the employee speaking.
            Use only facts present in the material given; never invent projects, customers, numbers or results.
            Keep it concise and specific. Plain text only, no markdown headings.
            """;

    private final String apiKey;
    private final String model;
    private final String companyName;
    private volatile AnthropicClient client;

    public PmsAi(@Value("${recruitment.ai.api-key:${ANTHROPIC_API_KEY:}}") String apiKey,
            @Value("${pms.ai.model:${recruitment.ai.model:claude-opus-5-5}}") String model,
            @Value("${company.name:GenNext PLM}") String companyName) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model;
        this.companyName = companyName;
    }

    public boolean configured() {
        return !apiKey.isEmpty();
    }

    private AnthropicClient client() {
        if (!configured()) throw new IllegalStateException("AI is not switched on yet. Ask the admin to add the Anthropic API key on the server.");
        AnthropicClient current = client;
        if (current == null) {
            synchronized (this) {
                if (client == null) client = AnthropicOkHttpClient.builder().apiKey(apiKey).build();
                current = client;
            }
        }
        return current;
    }

    /** Turns one month of the employee's daily status reports into project-evaluation entries. */
    public MonthDraft draftMonth(String employeeName, String designation, String monthLabel, String workLog) {
        String prompt = """
                Employee: %s (%s)
                Month: %s

                Below is everything this employee logged in their daily status reports for the month, grouped by project.
                Write the project-evaluation entries for this month: for each project (at most 3, most work first) list the
                concrete achievements and outcomes, not a diary of tasks. Merge repeated work. Billing: say Yes only if the
                log marks the work as billable or client work, No if internal, otherwise leave it empty.

                <work_log>
                %s
                </work_log>
                """.formatted(employeeName, blank(designation), monthLabel, workLog);
        return ask(MonthDraft.class, prompt, BetaOutputConfig.Effort.MEDIUM, 8000L);
    }

    /** Rewrites an achievement or goal more clearly without adding facts. */
    public Polished polish(String kind, String text) {
        String instruction = "goal".equals(kind)
                ? "Rewrite this performance goal so it is SMART (specific, measurable, achievable, relevant, time-bound). Keep the employee's intent and format 'Short title: description'."
                : "Rewrite these project achievements as 2-4 crisp lines, each starting with '- ', focusing on outcomes. Keep every fact; add none.";
        return ask(Polished.class, instruction + "\n\n<text>\n" + text + "\n</text>", BetaOutputConfig.Effort.LOW, 4000L);
    }

    /** Suggests 3 personal and 3 organisation goals from the employee's role and recent project work. */
    public GoalPlan suggestGoals(String employeeName, String designation, String recentWork, String currentGoals) {
        String prompt = """
                Employee: %s, %s.
                Suggest next year's goals: exactly 3 personal growth goals and exactly 3 organisation goals.
                Base them on the employee's actual recent work below, so they are realistic and build on it.
                Each goal: 'Short title: what will be done and how success is measured'. Pick a timeline for each.

                <recent_project_work>
                %s
                </recent_project_work>

                <goals_already_written_by_employee>
                %s
                </goals_already_written_by_employee>
                If the employee already wrote goals, keep their intent and improve them rather than replacing them.
                """.formatted(employeeName, blank(designation), blank(recentWork), blank(currentGoals));
        return ask(GoalPlan.class, prompt, BetaOutputConfig.Effort.MEDIUM, 8000L);
    }

    /** Drafts the self-review and suggests a rating per competency, with evidence. */
    public SelfReview draftSelfReview(String employeeName, String designation, String cycle, String evaluations, String goals, List<String> competencies) {
        String prompt = """
                Employee: %s, %s. Appraisal cycle: %s.
                Draft this employee's self-review and suggest a self-rating for each competency, using only the evidence below.
                Be honest and balanced: do not give 9 or 10 unless the evidence clearly shows outstanding work.
                Competencies (use these keys exactly): %s

                <project_evaluations>
                %s
                </project_evaluations>

                <goals>
                %s
                </goals>
                """.formatted(employeeName, blank(designation), cycle, String.join(", ", competencies), blank(evaluations), blank(goals));
        return ask(SelfReview.class, prompt, BetaOutputConfig.Effort.MEDIUM, 8000L);
    }

    /** Helps the reporting manager review: evidence-based strengths, growth areas and suggested ratings. The manager decides. */
    public ManagerBrief managerBrief(String employeeName, String designation, String cycle, String evaluations, String goals,
            String selfRatings, String selfReview, List<String> competencies) {
        String prompt = """
                You are now helping the reporting MANAGER review %s (%s) for the %s appraisal cycle.
                Write in the third person, for the manager only. Judge only the work evidence below. Do not consider or mention age,
                gender, health, family, religion or any other personal attribute. Where the records are thin, say so instead of guessing.
                Ratings are on a 1-10 scale; reserve 9-10 for clearly outstanding evidence. Competency keys: %s

                <project_evaluations>
                %s
                </project_evaluations>
                <goals>
                %s
                </goals>
                <employee_self_ratings>
                %s
                </employee_self_ratings>
                <employee_self_review>
                %s
                </employee_self_review>
                """.formatted(employeeName, blank(designation), cycle, String.join(", ", competencies), blank(evaluations), blank(goals),
                blank(selfRatings), blank(selfReview));
        return ask(ManagerBrief.class, prompt, BetaOutputConfig.Effort.MEDIUM, 10000L);
    }

    /** Drafts the manager's summary from the evidence, the manager's own ratings and notes. */
    public ManagerSummary managerSummary(String employeeName, String designation, String cycle, String evaluations, String goals,
            String managerRatings, String managerNotes, String designationChange) {
        String prompt = """
                Write the reporting manager's appraisal summary for %s (%s), %s cycle, in the manager's voice (third person about the employee).
                Cover key contributions with evidence, strengths, areas to develop, and focus for next year. It must agree with the
                manager's ratings below. Mention the designation change recommendation only if it is Yes. Do not mention personal attributes.

                <manager_ratings>
                %s
                </manager_ratings>
                <manager_notes>
                %s
                </manager_notes>
                <designation_change_recommended>%s</designation_change_recommended>
                <project_evaluations>
                %s
                </project_evaluations>
                <goals>
                %s
                </goals>
                """.formatted(employeeName, blank(designation), cycle, blank(managerRatings), blank(managerNotes), blank(designationChange),
                blank(evaluations), blank(goals));
        return ask(ManagerSummary.class, prompt, BetaOutputConfig.Effort.LOW, 6000L);
    }

    /** Calibration across the organisation for HR: patterns in ratings and progress. Uses only names, roles, managers and numbers. */
    public Calibration calibration(String cycle, String table) {
        String prompt = """
                You are helping HR calibrate the %s appraisal cycle. Below is one line per employee (ratings are on a 1-10 scale; blank = not yet given).
                Find patterns HR should act on: spread of ratings, managers whose average rating is far from the others, large gaps between
                self and manager ratings, designation-change recommendations that do not fit the ratings, and teams whose progress is stuck.
                Use exact numbers. Do not speculate about reasons that relate to personal attributes.

                <employees>
                %s
                </employees>
                """.formatted(cycle, table);
        return ask(Calibration.class, prompt, BetaOutputConfig.Effort.MEDIUM, 10000L);
    }

    /** Suggests the final rating and decisions for one employee; HR decides. */
    public FinalRecommendation finalRecommendation(String employeeName, String designation, String cycle, String selfScores, String managerScores,
            String managerSummary, String managerDecisions, String evaluations, String goals) {
        String prompt = """
                You are helping HR close %s's (%s) %s appraisal. Suggest the final rating (1-10) and the designation/level decisions.
                Weigh the manager's ratings most, check them against the work evidence, and note inconsistencies. Judge only work evidence.

                <self_ratings>%s</self_ratings>
                <manager_ratings>%s</manager_ratings>
                <manager_decisions>%s</manager_decisions>
                <manager_summary>
                %s
                </manager_summary>
                <project_evaluations>
                %s
                </project_evaluations>
                <goals>
                %s
                </goals>
                """.formatted(employeeName, blank(designation), cycle, blank(selfScores), blank(managerScores), blank(managerDecisions),
                blank(managerSummary), blank(evaluations), blank(goals));
        return ask(FinalRecommendation.class, prompt, BetaOutputConfig.Effort.MEDIUM, 8000L);
    }

    /** Kick-off email from HR to an employee when their appraisal is opened. */
    public InviteEmail pmsInvite(String employeeName, String hrName, String hrDesignation, String cycle, String period, String startDate, String endDate,
            String managerName, String portalUrl, String note) {
        String prompt = """
                Write a short, warm, professional email from HR to an employee whose annual appraisal has just been opened.
                Employee: %s. Reporting manager: %s. Appraisal cycle: %s (covers %s). Open from %s; please submit by %s.
                Explain the three steps on the PMS page of the HR portal (%s): monthly project evaluation, goal settings (3 personal + 3 organisation goals),
                and self-assessment (10 competencies rated 1-10 plus a self-review). Mention that AI buttons can draft each part from their daily
                status reports, which they should review and edit before submitting. Sign off as %s, %s, HR.
                Extra note from HR to include if not empty: %s
                """.formatted(employeeName, blank(managerName), cycle, period, startDate, endDate, portalUrl, hrName, blank(hrDesignation), blank(note));
        return ask(InviteEmail.class, prompt, BetaOutputConfig.Effort.LOW, 4000L);
    }

    /** Leadership report for a cycle from progress and ratings. */
    public CycleReport cycleReport(String cycle, String table) {
        String prompt = """
                Write the %s appraisal cycle summary report for company leadership from the data below (ratings on a 1-10 scale; blank = not given yet).
                Cover completion progress, rating outcomes, designation changes and what needs attention. Use exact numbers.
                Do not single out individuals negatively by name; refer to teams or counts instead.

                <employees>
                %s
                </employees>
                """.formatted(cycle, table);
        return ask(CycleReport.class, prompt, BetaOutputConfig.Effort.MEDIUM, 8000L);
    }

    private <T> T ask(Class<T> type, String prompt, BetaOutputConfig.Effort effort, long maxTokens) {
        var params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(maxTokens)
                .system(STYLE.formatted(companyName))
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .outputConfig(type, effort)
                .fallbacksDefault()
                .addUserMessage(prompt)
                .build();
        StructuredMessage<T> message = client().beta().messages().create(params);
        if (message.stopReason().map(BetaStopReason.REFUSAL::equals).orElse(false)) {
            throw new IllegalStateException("The AI could not help with this one. Please write it yourself.");
        }
        if (message.stopReason().map(BetaStopReason.MAX_TOKENS::equals).orElse(false)) {
            throw new IllegalStateException("The AI answer was cut short. Please try again.");
        }
        return message.content().stream().flatMap(block -> block.text().stream()).map(t -> t.text()).findFirst()
                .orElseThrow(() -> new IllegalStateException("The AI returned no answer. Please try again."));
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? "not given" : value.trim();
    }
}
