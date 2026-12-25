package com.gennext.gnspider.attendance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Turns a device position ("latitude,longitude,accuracy") into a short readable address such as
 * "Koramangala, Bengaluru, Karnataka". Best effort: returns null when switched off, slow or unreachable,
 * so a punch never fails because of it.
 */
@Component
public class ReverseGeocoder {
    private static final Logger log = LoggerFactory.getLogger(ReverseGeocoder.class);

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper json;
    private final boolean enabled;
    private final String url;
    /** Recent answers, so clicking the same location again does not ask the map service twice. */
    private final Map<String, String> cache = new ConcurrentHashMap<>();

    public ReverseGeocoder(ObjectMapper json,
            @Value("${attendance.geocode.enabled:true}") boolean enabled,
            @Value("${attendance.geocode.url:https://nominatim.openstreetmap.org/reverse}") String url) {
        this.json = json;
        this.enabled = enabled;
        this.url = url;
    }

    /** @param gps a position already checked by {@link AttendanceService#gps(Object)}, or null */
    public String lookup(String gps) {
        if (!enabled || gps == null) return null;
        String[] parts = gps.split(",");
        String key = parts[0] + "," + parts[1];
        String known = cache.get(key);
        if (known != null) return known;
        String found = fetch(parts);
        if (found != null) {
            if (cache.size() > 2000) cache.clear();
            cache.put(key, found);
        }
        return found;
    }

    private String fetch(String[] parts) {
        try {
            URI uri = URI.create(String.format(Locale.ROOT, "%s?format=jsonv2&zoom=17&addressdetails=1&lat=%s&lon=%s", url, parts[0], parts[1]));
            HttpRequest request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(4))
                    .header("User-Agent", "GNSpider-HRMS/1.0 (attendance location)")
                    .header("Accept-Language", "en")
                    .GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("Reverse geocoding returned HTTP {}", response.statusCode());
                return null;
            }
            return shortAddress(json.readTree(response.body()));
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception exception) {
            log.warn("Reverse geocoding failed: {}", exception.getMessage());
            return null;
        }
    }

    /** Area, city and state, e.g. "HSR Layout, Bengaluru, Karnataka"; falls back to the full name. */
    static String shortAddress(JsonNode node) {
        JsonNode a = node.path("address");
        List<String> parts = new ArrayList<>();
        add(parts, first(a, "road", "pedestrian"));
        add(parts, first(a, "neighbourhood", "suburb", "quarter", "residential", "hamlet"));
        add(parts, first(a, "city", "town", "village", "municipality", "county", "state_district"));
        add(parts, first(a, "state"));
        add(parts, first(a, "postcode"));
        String text = parts.isEmpty() ? node.path("display_name").asText("") : String.join(", ", parts);
        text = text.trim();
        if (text.isEmpty()) return null;
        return text.length() > 255 ? text.substring(0, 255) : text;
    }

    private static String first(JsonNode address, String... keys) {
        for (String key : keys) {
            String value = address.path(key).asText("").trim();
            if (!value.isEmpty()) return value;
        }
        return "";
    }

    private static void add(List<String> parts, String value) {
        if (!value.isEmpty() && !parts.contains(value)) parts.add(value);
    }
}
