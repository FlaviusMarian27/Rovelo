package ro.rovelo.backend.assistant;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import ro.rovelo.backend.assistant.AssistantDtos.ReplanRequest;
import ro.rovelo.backend.assistant.AssistantDtos.ReplanResponse;
import ro.rovelo.backend.assistant.AssistantDtos.ReplanStop;
import ro.rovelo.backend.planner.Place;
import ro.rovelo.backend.planner.PlaceRepository;

/**
 * Replan cu Rovi: utilizatorul e în urmă, aplicația trimite opririle rămase și cât câștigă
 * scoțând-o pe fiecare (calculul rămâne în aplicație). Rovi alege CE scoatem: păstrează locurile
 * importante și pe cele care se potrivesc intereselor, și explică într-o propoziție.
 * Dacă răspunsul nu e valid, întoarcem eroare și aplicația folosește algoritmul ei local.
 */
@Service
public class ReplanService {

    private static final Logger log = LoggerFactory.getLogger(ReplanService.class);

    private static final Map<String, String> LANGUAGES = Map.of(
            "en", "English", "ro", "Romanian", "de", "German", "fr", "French",
            "es", "Spanish", "it", "Italian", "hu", "Hungarian");

    private final AiClient ai;
    private final PlaceRepository places;
    private final JsonMapper json = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    public ReplanService(AiClient ai, PlaceRepository places) {
        this.ai = ai;
        this.places = places;
    }

    public ReplanResponse replan(ReplanRequest req) {
        // cât de cunoscut e fiecare loc (scorul din OSM: Wikipedia, monument etc.), dacă îl avem
        Map<String, Double> importance = places.findAllById(req.stops().stream().map(ReplanStop::id).toList())
                .stream()
                .collect(Collectors.toMap(Place::getId, Place::getBaseScore, (a, b) -> a));

        StringBuilder user = new StringBuilder()
                .append("The walker is ").append(req.lateMin()).append(" minutes behind schedule.\n");
        if (req.interests() != null && !req.interests().isEmpty()) {
            user.append("Their interests: ").append(String.join(", ", req.interests())).append(".\n");
        }
        user.append("Upcoming stops, in walking order:\n");
        for (ReplanStop s : req.stops()) {
            user.append("- id=").append(s.id())
                    .append(" | ").append(s.name())
                    .append(" | type=").append(s.kind() == null ? "place" : s.kind())
                    .append(" | visit ").append(s.visitMinutes()).append(" min")
                    .append(" | removing it saves ").append(s.savesMinutes()).append(" min");
            Double score = importance.get(s.id());
            if (score != null) user.append(" | importance ").append(Math.round(score * 10) / 10.0);
            user.append('\n');
        }

        Map<String, Object> msg = ai.complete(List.of(
                Map.of("role", "system", "content", prompt(req.lang())),
                Map.of("role", "user", "content", user.toString())), List.of());
        return parse(msg.get("content"), req);
    }

    private static String prompt(String lang) {
        return """
               You are Rovi, a friendly walking guide. The walker is running late and you must
               shorten the rest of the walk by removing some upcoming stops.
               Rules:
               - Remove as FEW stops as possible, but enough that the minutes saved add up to
                 roughly the delay (it's fine to save a bit less if the only other option is
                 removing a famous landmark).
               - Prefer removing generic or less important stops (higher "importance" = more
                 notable) and stops that don't match the walker's interests.
               - Never remove all stops. Use only ids from the list.
               - reason: ONE short sentence in %s, addressed to the walker ("you"), saying what
                 you kept and why. No markdown, no emojis.
               Answer ONLY with JSON: {"remove": ["id", ...], "reason": "..."}
               """.formatted(LANGUAGES.getOrDefault(lang, "English"));
    }

    @SuppressWarnings("unchecked")
    private ReplanResponse parse(Object content, ReplanRequest req) {
        String text = content == null ? "" : content.toString();
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try {
                Map<String, Object> m = json.readValue(text.substring(start, end + 1), Map.class);
                Set<String> allowed = req.stops().stream().map(ReplanStop::id)
                        .collect(Collectors.toCollection(LinkedHashSet::new));
                List<String> remove = new ArrayList<>();
                if (m.get("remove") instanceof List<?> ids) {
                    for (Object id : ids) {
                        String s = String.valueOf(id);
                        if (allowed.contains(s) && !remove.contains(s)) remove.add(s);
                    }
                }
                // ceva de scos, dar nu tot (afară de cazul în care mai e o singură oprire)
                if (!remove.isEmpty() && (remove.size() < allowed.size() || allowed.size() == 1)) {
                    String reason = m.get("reason") == null ? null : m.get("reason").toString().trim();
                    return new ReplanResponse(remove, reason == null || reason.isEmpty() ? null : reason);
                }
            } catch (JacksonException | ClassCastException e) {
                log.warn("replan JSON: {}", e.getMessage());
            }
        }
        log.warn("replan: unusable answer: {}", text.length() > 200 ? text.substring(0, 200) : text);
        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The assistant is unavailable right now.");
    }
}
