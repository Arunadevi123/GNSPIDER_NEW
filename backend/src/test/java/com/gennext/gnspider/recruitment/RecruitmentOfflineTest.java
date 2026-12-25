package com.gennext.gnspider.recruitment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;

/** Checks that need no database, mail server or AI key. */
class RecruitmentOfflineTest {

    private static byte[] docx(String documentXml) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zip.write("<Types/>".getBytes(StandardCharsets.UTF_8));
            zip.putNextEntry(new ZipEntry("word/document.xml"));
            zip.write(documentXml.getBytes(StandardCharsets.UTF_8));
        }
        return out.toByteArray();
    }

    @Test
    void readsWordResumeText() throws Exception {
        byte[] data = docx("<w:document><w:body>"
                + "<w:p><w:r><w:t>Priya Sharma</w:t></w:r></w:p>"
                + "<w:p><w:r><w:t>priya@example.com</w:t></w:r><w:r><w:tab/><w:t>Java &amp; Spring Boot</w:t></w:r></w:p>"
                + "</w:body></w:document>");
        assertEquals(ResumeFiles.Kind.DOCX, ResumeFiles.kind("Priya.docx", data));
        String text = ResumeFiles.docxText(data);
        assertTrue(text.startsWith("Priya Sharma\n"), text);
        assertTrue(text.contains("priya@example.com\tJava & Spring Boot"), text);
    }

    @Test
    void recognisesSupportedFilesOnly() {
        assertEquals(ResumeFiles.Kind.PDF, ResumeFiles.kind("cv.bin", "%PDF-1.7 ...".getBytes(StandardCharsets.UTF_8)));
        assertEquals(ResumeFiles.Kind.TEXT, ResumeFiles.kind("cv.txt", "hello".getBytes(StandardCharsets.UTF_8)));
        assertNull(ResumeFiles.kind("cv.doc", new byte[] {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0}));
        assertNull(ResumeFiles.kind("photo.png", new byte[] {(byte) 0x89, 'P', 'N', 'G'}));
    }

    /** The SDK derives and checks the JSON schema locally when the request is built; an unsupported shape throws here. */
    @Test
    void aiOutputSchemasAreAccepted() {
        StructuredMessageCreateParams<RecruitmentAi.Screening> screening = MessageCreateParams.builder()
                .model("claude-opus-5-5").maxTokens(1000L).outputConfig(RecruitmentAi.Screening.class).addUserMessage("x").build();
        StructuredMessageCreateParams<RecruitmentAi.EmailDraft> email = MessageCreateParams.builder()
                .model("claude-opus-5-5").maxTokens(1000L).outputConfig(RecruitmentAi.EmailDraft.class).addUserMessage("x").build();
        String schema = screening.rawParams().outputConfig().orElseThrow().toString();
        assertTrue(schema.contains("matchScore") && schema.contains("missingSkills"), schema);
        assertTrue(email.rawParams().outputConfig().orElseThrow().toString().contains("subject"));
    }

    @Test
    void aiIsOffWithoutKey() {
        assertFalse(new RecruitmentAi("", "claude-opus-5-5", 60, "GenNext PLM").configured());
        assertTrue(new RecruitmentAi("sk-test", "claude-opus-5-5", 60, "GenNext PLM").configured());
    }
}
