package com.gennext.gnspider.config;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;

/** Starts only Spring's JSON setup (no database) and checks API output is repaired and dates still work. */
@SpringBootTest(classes = {JacksonAutoConfiguration.class, TextRepair.class})
class TextRepairWiringTest {
    @Autowired ObjectMapper mapper;

    @Test
    void apiJsonIsRepaired() throws Exception {
        String json = mapper.writeValueAsString(Map.of("name", "Hariharan T\u00C2\u00A0G", "date", LocalDate.of(2026, 12, 22)));
        assertEquals("Hariharan T G", mapper.readTree(json).get("name").asText());
        assertEquals("2026-12-22", mapper.readTree(json).get("date").asText());
    }
}
