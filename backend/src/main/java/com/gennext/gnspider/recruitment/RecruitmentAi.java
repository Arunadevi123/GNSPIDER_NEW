package com.gennext.gnspider.recruitment;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaBase64PdfSource;
import com.anthropic.models.beta.messages.BetaContentBlockParam;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The AI side of recruitment: reads a resume against a position's requirements, and drafts interview invitations.
 * Uses Claude through the Anthropic Java SDK. The API key comes from ANTHROPIC_API_KEY (or recruitment.ai.api-key),
 * never from the code.
 */
@Component
public class RecruitmentAi {

    /** What the AI returns for one resume. */
    public record Screening(
            @JsonPropertyDescription("Candidate's full name as written in the resume") String candidateName,
            @JsonPropertyDescription("Candidate's email address from the resume, or empty if none") String email,
            @JsonPropertyDescription("Candidate's phone number from the resume, or empty if none") String phone,
            @JsonPropertyDescription("Total professional experience in years, e.g. 3.5; 0 for freshers") double totalExperienceYears,
            @JsonPropertyDescription("Current or most recent employer, or empty") String currentCompany,
            @JsonPropertyDescription("Current city/location, or empty") String currentLocation,
            @JsonPropertyDescription("Main technical and professional skills found in the resume") List<String> skills,
            @JsonPropertyDescription("Required skills of the position that the resume clearly shows") List<String> matchedSkills,
            @JsonPropertyDescription("Required skills of the position that the resume does not show") List<String> missingSkills,
            @JsonPropertyDescription("Fit for this position from 0 (no fit) to 100 (excellent fit)") int matchScore,
            @JsonPropertyDescription("Exactly SHORTLIST or REJECT") String recommendation,
            @JsonPropertyDescription("Two or three sentences for HR summarising the candidate's fit") String summary,
            @JsonPropertyDescription("Short, specific, job-related reasons for the recommendation") List<String> reasons) {}

    /** An interview invitation written by the AI, for HR to review before sending. */
    public record EmailDraft(
            @JsonPropertyDescription("Email subject line") String subject,
            @JsonPropertyDescription("Plain-text email body, including greeting and signature") String body) {}

    /** The position a resume is screened against. */
    public record Position(String role, String requiredSkills, String experience, String location, String responsibilities) {}

    /** Details that must appear in an interview invitation. */
    public record InviteFacts(String candidateName, String role, String roundName, int roundNo, String dateTimeIst, int durationMinutes,
            String mode, String meetingLink, String venue, String interviewer, String senderName, String senderDesignation,
            String senderEmail, String companyName, String extraNote) {}

    private static final String SCREENING_SYSTEM = """
            You are a recruitment screening assistant for %s. You read one candidate's resume and assess it
            against one open position, so that HR can decide quickly. HR makes the final decision; you recommend.

            Fairness rules (always follow):
            - Judge only job-related evidence: skills, tools, relevant experience, projects, education and certifications.
            - Never let name, gender, age, date of birth, photo, marital status, religion, caste, nationality, or gaps
              explained by health or family affect the score.
            - If the resume does not show a skill, treat it as missing; do not assume it.

            Scoring guide for matchScore:
            - 80-100: has nearly all required skills and the required experience.
            - 60-79: has most core skills; small gaps that can be learned on the job.
            - 40-59: partial fit; important skills or experience missing.
            - 0-39: little relevant fit.
            Recommend SHORTLIST when matchScore is %d or more, otherwise REJECT.
            Experience: count professional work only (internships count as half). Compare with the required
            experience; a candidate within about one year of it can still be shortlisted if skills are strong.
            Copy name, email and phone exactly as they appear in the resume. Keep reasons short and factual.
            """;

    private final String apiKey;
    private final String model;
    private final int shortlistScore;
    private final String companyName;
    private volatile AnthropicClient client;

    public RecruitmentAi(@Value("${recruitment.ai.api-key:${ANTHROPIC_API_KEY:}}") String apiKey,
            @Value("${recruitment.ai.model:claude-opus-5-5}") String model,
            @Value("${recruitment.ai.shortlist-score:60}") int shortlistScore,
            @Value("${company.name:GenNext PLM}") String companyName) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model;
        this.shortlistScore = shortlistScore;
        this.companyName = companyName;
    }

    public boolean configured() {
        return !apiKey.isEmpty();
    }

    public int shortlistScore() {
        return shortlistScore;
    }

    private AnthropicClient client() {
        if (!configured()) throw new IllegalStateException("AI is not configured. Set ANTHROPIC_API_KEY on the server.");
        AnthropicClient current = client;
        if (current == null) {
            synchronized (this) {
                if (client == null) client = AnthropicOkHttpClient.builder().apiKey(apiKey).build();
                current = client;
            }
        }
        return current;
    }

    /** Screens one resume. A PDF is sent as a document; Word and text resumes are sent as their extracted text. */
    public Screening screen(Position position, ResumeFiles.Kind kind, byte[] data, String text) {
        String requirement = """
                Open position at %s
                Role: %s
                Required skills: %s
                Required experience: %s
                Location: %s
                Responsibilities: %s

                Assess the attached resume against this position.
                """.formatted(companyName, blank(position.role()), blank(position.requiredSkills()), blank(position.experience()),
                blank(position.location()), blank(position.responsibilities()));

        List<BetaContentBlockParam> content = new ArrayList<>();
        if (kind == ResumeFiles.Kind.PDF) {
            content.add(BetaContentBlockParam.ofDocument(BetaBase64PdfSource.builder().data(Base64.getEncoder().encodeToString(data)).build()));
        } else {
            content.add(BetaContentBlockParam.ofText("<resume>\n" + text + "\n</resume>"));
        }
        content.add(BetaContentBlockParam.ofText(requirement));

        StructuredMessageCreateParams<Screening> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(16000L)
                .system(SCREENING_SYSTEM.formatted(companyName, shortlistScore))
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .outputConfig(Screening.class, BetaOutputConfig.Effort.MEDIUM)
                .fallbacksDefault()
                .addUserMessageOfContentBlockParams(content)
                .build();
        return firstResult(client().beta().messages().create(params), "screen this resume");
    }

    /** Writes an interview invitation from the given facts; HR reviews and can edit it before it is sent. */
    public EmailDraft draftInvite(InviteFacts facts) {
        String prompt = """
                Write an interview invitation email to a job candidate.

                Facts (use exactly these; do not invent any other dates, links, salaries or promises):
                Company: %s
                Candidate: %s
                Position: %s
                Interview round: %s (round %d)
                Date and time: %s IST
                Duration: %d minutes
                Mode: %s
                Meeting link: %s
                Venue: %s
                Interviewer: %s
                Extra note from HR: %s

                Signature (the person sending this email):
                %s
                %s
                %s
                %s

                Style: warm, professional and concise Indian corporate English. Greet the candidate by name, confirm the
                round, date, time, duration and how to join (link or venue), ask them to confirm availability by replying
                to this email, mention keeping a copy of their resume and a valid ID handy, and end with the signature
                exactly as given. Leave out any fact above that is "not provided". Plain text only, no markdown.
                """.formatted(facts.companyName(), facts.candidateName(), facts.role(), facts.roundName(), facts.roundNo(),
                facts.dateTimeIst(), facts.durationMinutes(), facts.mode(), or(facts.meetingLink()), or(facts.venue()),
                or(facts.interviewer()), or(facts.extraNote()),
                facts.senderName(), or(facts.senderDesignation(), ""), facts.companyName(), facts.senderEmail());

        StructuredMessageCreateParams<EmailDraft> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(4000L)
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .outputConfig(EmailDraft.class, BetaOutputConfig.Effort.LOW)
                .fallbacksDefault()
                .addUserMessage(prompt)
                .build();
        return firstResult(client().beta().messages().create(params), "write this email");
    }

    private static <T> T firstResult(StructuredMessage<T> message, String task) {
        if (message.stopReason().map(BetaStopReason.REFUSAL::equals).orElse(false)) {
            throw new IllegalStateException("The AI declined to " + task + ". Please handle this one manually.");
        }
        if (message.stopReason().map(BetaStopReason.MAX_TOKENS::equals).orElse(false)) {
            throw new IllegalStateException("The AI answer was cut short. Please try again.");
        }
        return message.content().stream()
                .flatMap(block -> block.text().stream())
                .map(textBlock -> textBlock.text())
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("The AI returned no answer. Please try again."));
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? "not specified" : value.trim();
    }

    private static String or(String value) {
        return or(value, "not provided");
    }

    private static String or(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
