package com.gennext.gnspider.recruitment;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Recognises resume files and pulls plain text out of Word (.docx) files. PDFs go to the AI as they are. */
final class ResumeFiles {
    static final long MAX_BYTES = 5L * 1024 * 1024;

    enum Kind { PDF, DOCX, TEXT }

    private ResumeFiles() {}

    static Kind kind(String fileName, byte[] data) {
        String name = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT);
        if (data.length >= 4 && data[0] == '%' && data[1] == 'P' && data[2] == 'D' && data[3] == 'F') return Kind.PDF;
        if (name.endsWith(".docx") && data.length >= 2 && data[0] == 'P' && data[1] == 'K') return Kind.DOCX;
        if (name.endsWith(".txt")) return Kind.TEXT;
        return null;
    }

    static String contentType(Kind kind) {
        return switch (kind) {
            case PDF -> "application/pdf";
            case DOCX -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case TEXT -> "text/plain";
        };
    }

    /** Text of a .docx: paragraphs from word/document.xml, one per line. */
    static String docxText(byte[] data) throws IOException {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(data))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (!"word/document.xml".equals(entry.getName())) continue;
                byte[] xmlBytes = zip.readNBytes(20 * 1024 * 1024);
                String xml = new String(xmlBytes, StandardCharsets.UTF_8);
                String text = xml
                        .replaceAll("</w:p>", "\n")
                        .replaceAll("<w:tab/>", "\t")
                        .replaceAll("<w:br/>", "\n")
                        .replaceAll("<[^>]+>", "");
                return unescape(text).replaceAll("[ \\t]+\n", "\n").replaceAll("\n{3,}", "\n\n").trim();
            }
        }
        throw new IOException("This Word file has no readable text.");
    }

    private static String unescape(String text) {
        return text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&");
    }
}
