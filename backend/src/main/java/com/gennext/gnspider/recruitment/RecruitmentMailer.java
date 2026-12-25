package com.gennext.gnspider.recruitment;

import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/**
 * Sends recruitment emails from the company mailboxes listed in recruitment.mail.senders (Microsoft 365 by default).
 * Each mailbox's password comes from the environment: RECRUIT_MAIL_PASSWORD_<NAME>, where NAME is the part before
 * the @ in upper case with dots as underscores (megala.l@... -> RECRUIT_MAIL_PASSWORD_MEGALA_L).
 */
@Component
public class RecruitmentMailer {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter ICS = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'");

    private final Map<String, JavaMailSenderImpl> senders = new LinkedHashMap<>();

    public RecruitmentMailer(Environment env,
            @Value("${recruitment.mail.host:smtp.office365.com}") String host,
            @Value("${recruitment.mail.port:587}") int port,
            @Value("${recruitment.mail.senders:}") String senderList) {
        for (String address : Arrays.stream(senderList.split(",")).map(String::trim).filter(s -> s.contains("@")).toList()) {
            String key = "RECRUIT_MAIL_PASSWORD_" + address.substring(0, address.indexOf('@')).toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "_");
            String password = env.getProperty(key, "");
            if (password.isBlank()) continue;
            JavaMailSenderImpl sender = new JavaMailSenderImpl();
            sender.setHost(host);
            sender.setPort(port);
            sender.setUsername(address);
            sender.setPassword(password);
            sender.setDefaultEncoding(StandardCharsets.UTF_8.name());
            Properties props = sender.getJavaMailProperties();
            props.put("mail.transport.protocol", "smtp");
            props.put("mail.smtp.auth", "true");
            props.put("mail.smtp.starttls.enable", "true");
            props.put("mail.smtp.starttls.required", "true");
            props.put("mail.smtp.connectiontimeout", "15000");
            props.put("mail.smtp.timeout", "20000");
            props.put("mail.smtp.writetimeout", "20000");
            senders.put(address.toLowerCase(Locale.ROOT), sender);
        }
    }

    /** Mailboxes that have a password configured and can send. */
    public List<String> senders() {
        return new ArrayList<>(senders.keySet());
    }

    /** Calendar details attached as an .ics invite so the candidate can add the interview in one click. */
    public record Invite(LocalDateTime startIst, int durationMinutes, String title, String location, String description) {}

    public void send(String fromAddress, String fromName, String to, String subject, String body, Invite invite) throws Exception {
        JavaMailSenderImpl sender = senders.get(fromAddress == null ? "" : fromAddress.toLowerCase(Locale.ROOT));
        if (sender == null) throw new IllegalArgumentException("The mailbox " + fromAddress + " is not set up for sending.");
        MimeMessage message = sender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(message, invite != null, StandardCharsets.UTF_8.name());
        helper.setFrom(new InternetAddress(sender.getUsername(), fromName, StandardCharsets.UTF_8.name()));
        helper.setReplyTo(new InternetAddress(sender.getUsername(), fromName, StandardCharsets.UTF_8.name()));
        helper.setTo(to);
        helper.setSubject(subject);
        helper.setText(body, false);
        if (invite != null) {
            helper.addAttachment("interview.ics", new ByteArrayResource(ics(invite, sender.getUsername(), fromName, to).getBytes(StandardCharsets.UTF_8)),
                    "text/calendar; charset=UTF-8; method=REQUEST");
        }
        sender.send(message);
    }

    private static String ics(Invite invite, String organizer, String organizerName, String attendee) {
        String start = invite.startIst().atZone(IST).withZoneSameInstant(ZoneOffset.UTC).format(ICS);
        String end = invite.startIst().plusMinutes(invite.durationMinutes()).atZone(IST).withZoneSameInstant(ZoneOffset.UTC).format(ICS);
        String now = LocalDateTime.now(ZoneOffset.UTC).format(ICS);
        return String.join("\r\n",
                "BEGIN:VCALENDAR", "PRODID:-//GNSpider//Recruitment//EN", "VERSION:2.0", "METHOD:REQUEST",
                "BEGIN:VEVENT",
                "UID:" + UUID.randomUUID() + "@gnspider",
                "DTSTAMP:" + now, "DTSTART:" + start, "DTEND:" + end,
                "SUMMARY:" + escape(invite.title()),
                "LOCATION:" + escape(invite.location()),
                "DESCRIPTION:" + escape(invite.description()),
                "ORGANIZER;CN=" + escape(organizerName) + ":mailto:" + organizer,
                "ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:" + attendee,
                "END:VEVENT", "END:VCALENDAR", "");
    }

    private static String escape(String value) {
        return value == null ? "" : value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n");
    }
}
