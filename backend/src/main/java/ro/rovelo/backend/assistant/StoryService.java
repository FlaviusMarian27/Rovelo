package ro.rovelo.backend.assistant;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import ro.rovelo.backend.assistant.AssistantDtos.StoryRequest;
import ro.rovelo.backend.assistant.AssistantDtos.StoryResponse;
import ro.rovelo.backend.planner.Place;
import ro.rovelo.backend.planner.PlaceDetails;
import ro.rovelo.backend.planner.PlaceRepository;

/**
 * Povestea unui loc (ecranul Place story). Ca să nu inventeze, Rovi primește întâi faptele:
 * introducerea articolului de Wikipedia al locului (din etichetele OSM wikipedia / wikidata),
 * de preferat în limba utilizatorului, și etichetele OSM ale locului (an, arhitect, stil…).
 * Fără nimic din ele, scrie doar ce fel de loc e și ce să observi, fără ani, nume sau istorie.
 * Poveștile stau în memorie (id + limbă), ca a doua deschidere să nu mai coste nimic.
 */
@Service
public class StoryService {

    private static final Logger log = LoggerFactory.getLogger(StoryService.class);
    private static final int MAX_FACTS = 3500;
    private static final int MAX_CACHE = 1000;
    private static final String USER_AGENT = "Rovelo/1.0 (student project, UPT Timisoara)";

    private static final Map<String, String> LANGUAGES = Map.of(
            "en", "English", "ro", "Romanian", "de", "German", "fr", "French",
            "es", "Spanish", "it", "Italian", "hu", "Hungarian");

    private final AiClient ai;
    private final PlaceRepository places;
    private final RestClient http;
    private final JsonMapper json = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();
    private final Map<String, StoryResponse> cache = new ConcurrentHashMap<>();

    public StoryService(AiClient ai, PlaceRepository places) {
        this.ai = ai;
        this.places = places;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(8));
        this.http = RestClient.builder().requestFactory(factory).defaultHeader("User-Agent", USER_AGENT).build();
    }

    /** Povestea deja scrisă, dacă există (nu consumă din limita de cereri). */
    public StoryResponse cached(StoryRequest req) {
        return cache.get(key(req));
    }

    public StoryResponse story(StoryRequest req) {
        StoryResponse hit = cache.get(key(req));
        if (hit != null) return hit;
        Place place = places.findById(req.id())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Place not found."));

        String facts = wikipediaIntro(place, req.lang());
        Map<String, String> details = PlaceDetails.parse(place.getDetails(), json);
        boolean hasFacts = facts != null || !details.isEmpty();
        Map<String, Object> msg = ai.complete(List.of(
                Map.of("role", "system", "content", prompt(req, hasFacts)),
                Map.of("role", "user", "content", describe(place, req, facts, details))), List.of());
        String source = facts != null ? "wikipedia" : !details.isEmpty() ? "osm" : "ai";
        StoryResponse story = parse(msg.get("content"), source);
        if (story.story().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The assistant is unavailable right now.");
        }
        if (cache.size() >= MAX_CACHE) cache.clear();
        cache.put(key(req), story);
        return story;
    }

    private static String key(StoryRequest req) {
        return req.id() + "|" + req.lang();
    }

    // ---- Promptul ----

    private static String prompt(StoryRequest req, boolean hasFacts) {
        String language = LANGUAGES.getOrDefault(req.lang(), "English");
        String rules = hasFacts
                ? """
                  Use ONLY facts from the SOURCE text and the DETAILS list. Do not add dates, names,
                  numbers or events that are not there. Pick the most interesting facts, not all."""
                : """
                  There is no source about this place. Do NOT state any dates, names, history or
                  claims you cannot know. Write only 2 sentences about what kind of place it is and
                  what a visitor can do or notice there, in general terms.""";
        return """
               You are Rovi, a friendly walking guide in a mobile app. Write the story of one place
               for someone standing in front of it.
               Write in %s. Plain text, no markdown, no lists, no emojis.
               The story: 3-5 short sentences, warm and vivid, addressed to the visitor ("you").
               %s
               The tip: one short practical sentence (what to look at, when to come, what to try).
               The tip must not invent facts either.
               Answer ONLY with JSON: {"story": "...", "tip": "..."}
               """.formatted(language, rules.strip());
    }

    private static String describe(Place place, StoryRequest req, String facts, Map<String, String> details) {
        StringBuilder sb = new StringBuilder()
                .append("PLACE: ").append(place.getName())
                .append("\nTYPE: ").append(place.getKind());
        if (req.city() != null && !req.city().isBlank()) sb.append("\nCITY: ").append(req.city());
        if (!details.isEmpty()) {
            sb.append("\n\nDETAILS (OpenStreetMap tags):");
            details.forEach((k, v) -> sb.append("\n- ").append(k).append(": ").append(v));
        }
        if (facts != null) sb.append("\n\nSOURCE (Wikipedia):\n").append(facts);
        return sb.toString();
    }

    /** {"story","tip"}; dacă modelul nu respectă JSON-ul, tot textul devine povestea. */
    @SuppressWarnings("unchecked")
    private StoryResponse parse(Object content, String source) {
        String text = content == null ? "" : content.toString().trim();
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try {
                Map<String, Object> m = json.readValue(text.substring(start, end + 1), Map.class);
                String story = m.get("story") == null ? "" : m.get("story").toString().trim();
                String tip = m.get("tip") == null ? null : m.get("tip").toString().trim();
                if (!story.isEmpty()) return new StoryResponse(story, tip == null || tip.isEmpty() ? null : tip, source);
            } catch (JacksonException e) {
                log.debug("story JSON: {}", e.getMessage());
            }
        }
        text = text.replaceAll("^```\\w*|```$", "").trim();
        return new StoryResponse(text, null, source);
    }

    // ---- Wikipedia ----

    /** Introducerea articolului (text simplu), de preferat în limba cerută; null dacă nu are. */
    private String wikipediaIntro(Place place, String lang) {
        try {
            String[] article = article(place, lang);
            if (article == null) return null;
            String url = "https://" + article[0] + ".wikipedia.org/w/api.php?action=query&prop=extracts"
                    + "&exintro=1&explaintext=1&redirects=1&format=json&formatversion=2&titles="
                    + URLEncoder.encode(article[1], StandardCharsets.UTF_8);
            Map<String, Object> res = getJson(url);
            Object pages = map(res.get("query")).get("pages");
            if (!(pages instanceof List<?> list) || list.isEmpty()) return null;
            Object extract = map(list.get(0)).get("extract");
            if (extract == null || extract.toString().isBlank()) return null;
            String text = extract.toString().trim();
            return text.length() > MAX_FACTS ? text.substring(0, MAX_FACTS) : text;
        } catch (RestClientException | JacksonException | IllegalArgumentException | ClassCastException e) {
            log.warn("Wikipedia for {} failed: {}", place.getId(), e.getMessage());
            return null;
        }
    }

    /** [limbă, titlu]: articolul din limba utilizatorului (prin Wikidata), altfel cel din eticheta OSM. */
    private String[] article(Place place, String lang) {
        String wikidata = place.getWikidata();
        if (wikidata != null && wikidata.matches("Q\\d{1,12}")) {
            Map<String, Object> res = getJson("https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks"
                    + "&format=json&ids=" + wikidata);
            Map<String, Object> links = map(map(map(res.get("entities")).get(wikidata)).get("sitelinks"));
            for (String l : List.of(lang, "en")) {
                Object title = map(links.get(l + "wiki")).get("title");
                if (title != null) return new String[] {l, title.toString()};
            }
        }
        String tag = place.getWikipedia(); // "ro:Bastionul Theresia"
        if (tag != null) {
            int colon = tag.indexOf(':');
            if (colon > 0 && tag.substring(0, colon).matches("[a-z-]{2,12}")) {
                return new String[] {tag.substring(0, colon), tag.substring(colon + 1).trim()};
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getJson(String url) {
        String raw = http.get().uri(URI.create(url)).retrieve().body(String.class);
        return raw == null ? Map.of() : json.readValue(raw, Map.class);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        return o instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }
}
