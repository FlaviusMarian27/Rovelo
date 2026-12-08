package ro.rovelo.backend.planner;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Descrierea unui loc din datele OpenStreetMap (fără AI): păstrăm la import doar etichetele
 * care spun ceva unui vizitator. Aplicația le arată ca „Despre loc” (an, arhitect, stil…),
 * iar Rovi le folosește ca surse pentru poveste.
 */
public final class PlaceDetails {

    private PlaceDetails() {}

    /** Etichetele păstrate, în ordinea în care contează. */
    public static final List<String> KEYS = List.of(
            "description", "description:en", "description:ro", "description:de", "description:fr",
            "description:es", "description:it", "description:hu",
            "start_date", "architect", "building:architecture", "heritage", "ref:LMI",
            "religion", "denomination", "artist_name", "artwork_type", "inscription",
            "cuisine", "opening_hours", "addr:street", "addr:housenumber", "website", "contact:website");

    private static final int MAX_VALUE = 400;
    private static final int MAX_JSON = 4000;

    /** JSON cu etichetele găsite, sau null dacă nu e niciuna. */
    public static String fromTags(Map<String, String> tags, JsonMapper json) {
        Map<String, String> kept = new LinkedHashMap<>();
        for (String key : KEYS) {
            String v = tags.get(key);
            if (v == null || v.isBlank()) continue;
            v = v.trim();
            kept.put(key, v.length() > MAX_VALUE ? v.substring(0, MAX_VALUE) : v);
        }
        if (kept.isEmpty()) return null;
        String out = json.writeValueAsString(kept);
        while (out.length() > MAX_JSON && kept.size() > 1) {
            // prea lung (descrieri foarte mari): renunțăm la ultimele etichete
            kept.remove(kept.keySet().stream().reduce((a, b) -> b).orElseThrow());
            out = json.writeValueAsString(kept);
        }
        return out.length() > MAX_JSON ? null : out;
    }

    /** Etichetele salvate (gol dacă nu are). */
    @SuppressWarnings("unchecked")
    public static Map<String, String> parse(String details, JsonMapper json) {
        if (details == null || details.isBlank()) return Map.of();
        try {
            Map<String, Object> raw = json.readValue(details, Map.class);
            Map<String, String> out = new LinkedHashMap<>();
            raw.forEach((k, v) -> {
                if (v != null) out.put(k, v.toString());
            });
            return out;
        } catch (JacksonException e) {
            return Map.of();
        }
    }
}
