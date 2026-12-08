package ro.rovelo.backend.assistant;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import ro.rovelo.backend.assistant.AssistantDtos.RecognizeRequest;
import ro.rovelo.backend.assistant.AssistantDtos.RecognizeResponse;
import ro.rovelo.backend.planner.Place;
import ro.rovelo.backend.planner.PlaceRepository;
import ro.rovelo.backend.planner.PlannerDtos.Coord;
import ro.rovelo.backend.planner.PlannerService;

/**
 * Scan: ce clădire e în poză? Modelul (cu vedere) primește poza și locurile din `places`
 * aflate lângă tine, și alege unul dintre ele. Dacă nu e niciunul, poate da un nume, pe care
 * îl căutăm în oraș. Întoarcem mereu un loc din baza noastră (deci are poveste) sau 404.
 */
@Service
public class RecognizeService {

    private static final Logger log = LoggerFactory.getLogger(RecognizeService.class);
    private static final int NEAR_M = 400;      // cât de departe poate fi clădirea din poză
    private static final int MAX_CANDIDATES = 25;
    private static final int CITY_M = 15_000;   // căutarea după nume, dacă nu e printre candidați

    private final AiClient ai;
    private final PlaceRepository places;
    private final JsonMapper json = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    public RecognizeService(AiClient ai, PlaceRepository places) {
        this.ai = ai;
        this.places = places;
    }

    public RecognizeResponse recognize(RecognizeRequest req) {
        Coord here = req.location();
        List<Place> nearby = here == null ? List.of() : nearby(here);

        StringBuilder text = new StringBuilder()
                .append("City: ").append(req.city().name()).append('\n');
        if (nearby.isEmpty()) {
            text.append("The user's exact location is unknown.\n");
        } else {
            text.append("Places near the user (id | name | type | distance):\n");
            for (Place p : nearby) {
                text.append("- ").append(p.getId()).append(" | ").append(p.getName())
                        .append(" | ").append(p.getKind())
                        .append(" | ").append(Math.round(AssistantService.dist(here, p))).append(" m\n");
            }
        }

        Map<String, Object> userMsg = Map.of("role", "user", "content", List.of(
                Map.of("type", "text", "text", text.toString()),
                Map.of("type", "image_url", "image_url", Map.of("url", "data:image/jpeg;base64," + strip(req.image())))));
        Map<String, Object> msg = ai.complete(List.of(
                Map.of("role", "system", "content", PROMPT), userMsg), List.of());

        Answer answer = parse(msg.get("content"));
        Optional<Place> match = Optional.empty();
        if (answer.id != null) {
            match = nearby.stream().filter(p -> p.getId().equals(answer.id)).findFirst();
        }
        if (match.isEmpty() && answer.name != null && !"low".equals(answer.confidence)) {
            match = byName(answer.name, here != null ? here : req.city().coord());
        }
        Place place = match.orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "We couldn't recognize this place."));
        log.info("recognize → {} ({}, {})", place.getName(), answer.confidence, answer.id != null ? "nearby" : "by name");
        return new RecognizeResponse(AssistantService.toStop(place));
    }

    private static final String PROMPT = """
            You identify buildings and landmarks in photos for a city walking app.
            You get a photo and a list of places near the user. Decide which place is the main
            subject of the photo.
            - If it is one of the listed places, answer with its id.
            - If it is not in the list but you clearly recognize a famous landmark, give its name
              (official name, in the local language) and id null.
            - If you are not sure, answer id null and name null. Never guess a place just because
              it is the closest one.
            Answer ONLY with JSON: {"id": "..." or null, "name": "..." or null, "confidence": "high"|"medium"|"low"}
            """;

    private List<Place> nearby(Coord here) {
        double[] box = AssistantService.box(here, NEAR_M);
        return places.findByLatBetweenAndLonBetween(box[0], box[1], box[2], box[3]).stream()
                .filter(p -> AssistantService.dist(here, p) <= NEAR_M)
                .sorted(Comparator.comparingDouble(p -> AssistantService.dist(here, p)))
                .limit(MAX_CANDIDATES)
                .toList();
    }

    private Optional<Place> byName(String name, Coord around) {
        String q = PlannerService.normalize(name);
        if (q.length() < 3) return Optional.empty();
        double[] box = AssistantService.box(around, CITY_M);
        List<Place> found = new ArrayList<>(places.findTop60BySearchNameContainingAndLatBetweenAndLonBetween(
                q, box[0], box[1], box[2], box[3]));
        return found.stream().min(Comparator.comparingDouble(p -> AssistantService.dist(around, p)));
    }

    /** Fără prefixul „data:image/jpeg;base64,”, dacă aplicația l-a pus. */
    private static String strip(String image) {
        int comma = image.indexOf(',');
        return image.startsWith("data:") && comma > 0 ? image.substring(comma + 1) : image;
    }

    private record Answer(String id, String name, String confidence) {}

    @SuppressWarnings("unchecked")
    private Answer parse(Object content) {
        String text = content == null ? "" : content.toString();
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try {
                Map<String, Object> m = json.readValue(text.substring(start, end + 1), Map.class);
                return new Answer(clean(m.get("id")), clean(m.get("name")), clean(m.get("confidence")));
            } catch (JacksonException e) {
                log.warn("recognize JSON: {}", e.getMessage());
            }
        }
        return new Answer(null, null, "low");
    }

    private static String clean(Object o) {
        if (o == null) return null;
        String s = o.toString().trim();
        return s.isEmpty() || s.equalsIgnoreCase("null") ? null : s;
    }
}
