package com.gennext.gnspider.config;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.ser.std.StdSerializer;
import java.io.IOException;
import java.util.regex.Pattern;
import com.fasterxml.jackson.databind.Module;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Cleans text on its way out of the API so pages never show encoding junk: some old records were saved as UTF-8 that had been
 * read as Windows-1252, which turns a space into "Â " and quotes into "â€™". It also blanks the literal words "undefined" / "null"
 * that the old portal sometimes saved instead of an empty value. Only these exact patterns are touched.
 */
@Configuration
public class TextRepair {
    private static final Pattern MOJIBAKE_SPACE = Pattern.compile("\u00C2[\u00A0 ]|\u00C3\u0082\u00C2\u00A0");
    private static final Pattern EXTRA_SPACES = Pattern.compile("[ \u00A0]{2,}");

    public static String repair(String value) {
        if (value == null || value.isEmpty()) return value;
        String trimmed = value.trim();
        if (trimmed.equalsIgnoreCase("undefined") || trimmed.equalsIgnoreCase("null")) return "";
        boolean suspicious = false;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\u00C2' || c == '\u00C3' || c == '\u00E2' || c == '\u00A0') { suspicious = true; break; }
        }
        if (!suspicious) return value;
        String out = MOJIBAKE_SPACE.matcher(value).replaceAll(" ")
                .replace("\u00E2\u20AC\u2122", "\u2019").replace("\u00E2\u20AC\u02DC", "\u2018")
                .replace("\u00E2\u20AC\u0153", "\u201C").replace("\u00E2\u20AC\u009D", "\u201D")
                .replace("\u00E2\u20AC\u201C", "\u2013").replace("\u00E2\u20AC\u201D", "\u2014")
                .replace("\u00E2\u20AC\u00A6", "\u2026").replace('\u00A0', ' ');
        return EXTRA_SPACES.matcher(out).replaceAll(" ");
    }

    /** Spring Boot adds every Module bean to the API's JSON mapper, alongside its own modules. */
    @Bean
    public Module textRepairModule() {
        SimpleModule module = new SimpleModule("TextRepair");
        module.addSerializer(String.class, new StdSerializer<>(String.class) {
            @Override
            public void serialize(String value, JsonGenerator gen, SerializerProvider provider) throws IOException {
                gen.writeString(repair(value));
            }
        });
        return module;
    }
}
