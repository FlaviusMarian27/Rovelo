package ro.rovelo.backend.assistant;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import ro.rovelo.backend.assistant.AssistantDtos.ChatRequest;
import ro.rovelo.backend.assistant.AssistantDtos.ChatResponse;
import ro.rovelo.backend.assistant.AssistantDtos.Message;
import ro.rovelo.backend.planner.Place;
import ro.rovelo.backend.planner.PlaceRepository;
import ro.rovelo.backend.planner.PlannerDtos.Coord;
import ro.rovelo.backend.planner.PlannerDtos.PlanRequest;
import ro.rovelo.backend.planner.PlannerDtos.PlanResponse;
import ro.rovelo.backend.planner.PlannerDtos.PlannedStop;
import ro.rovelo.backend.planner.PlannerService;
import ro.rovelo.backend.planner.PoiKind;

/**
 * Rovi, agentul AI: modelul primește conversația și poate folosi uneltele noastre
 * (function calling), iar noi le executăm pe datele reale din `places`:
 *   - search_places: caută locuri (după nume sau tip) în jurul utilizatorului / al orașului;
 *   - plan_walk: face o plimbare cu generatorul nostru (PlannerService).
 * Bucla: model → (unelte → model)* → răspuns, maxim MAX_STEPS pași.
 */
@Service
public class AssistantService {

    private static final int MAX_STEPS = 4;
    private static final int MAX_HISTORY = 16; // ultimele mesaje trimise modelului
    private static final double SAME_CITY_M = 25_000;

    private static final Map<String, String> LANGUAGES = Map.of(
            "en", "English", "ro", "Romanian", "de", "German", "fr", "French",
            "es", "Spanish", "it", "Italian", "hu", "Hungarian");

    private final AiClient ai;
    private final PlannerService planner;
    private final PlaceRepository places;

    public AssistantService(AiClient ai, PlannerService planner, PlaceRepository places) {
        this.ai = ai;
        this.planner = planner;
        this.places = places;
    }

    /** Ce s-a întâmplat cât a lucrat agentul (ce trimitem aplicației pe lângă text). */
    private static final class Turn {
        PlanResponse route;
        List<PlannedStop> places = List.of();
    }

    @SuppressWarnings("unchecked")
    public ChatResponse chat(ChatRequest req) {
        Coord center = startPoint(req);
        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", systemPrompt(req)));
        List<Message> history = req.messages();
        for (Message m : history.subList(Math.max(0, history.size() - MAX_HISTORY), history.size())) {
            messages.add(Map.of("role", m.role(), "content", m.text()));
        }

        Turn turn = new Turn();
        for (int step = 0; step < MAX_STEPS; step++) {
            // la ultimul pas nu mai dăm unelte: modelul trebuie să răspundă
            Map<String, Object> msg = ai.complete(messages, step < MAX_STEPS - 1 ? TOOLS : List.of());
            List<Map<String, Object>> calls = (List<Map<String, Object>>) msg.get("tool_calls");
            if (calls == null || calls.isEmpty()) {
                String text = msg.get("content") == null ? "" : msg.get("content").toString().trim();
                return new ChatResponse(text, turn.route, mentioned(turn.places, text));
            }
            // păstrăm cererea de unelte în conversație, apoi rezultatul fiecărei unelte
            Map<String, Object> assistant = new LinkedHashMap<>();
            assistant.put("role", "assistant");
            assistant.put("content", msg.get("content") == null ? "" : msg.get("content"));
            assistant.put("tool_calls", calls);
            messages.add(assistant);
            for (Map<String, Object> call : calls) {
                Map<String, Object> fn = (Map<String, Object>) call.get("function");
                String name = fn == null ? "" : String.valueOf(fn.get("name"));
                Map<String, Object> args = ai.parseArgs(fn == null ? null : fn.get("arguments"));
                Object result = runTool(name, args, req, center, turn);
                Map<String, Object> toolMsg = new LinkedHashMap<>();
                toolMsg.put("role", "tool");
                toolMsg.put("tool_call_id", call.get("id"));
                toolMsg.put("name", name);
                toolMsg.put("content", ai.toJson(result));
                messages.add(toolMsg);
            }
        }
        return new ChatResponse("", turn.route, turn.places);
    }

    // ---- Uneltele ----

    private Object runTool(String name, Map<String, Object> args, ChatRequest req, Coord center, Turn turn) {
        try {
            return switch (name) {
                case "search_places" -> searchPlaces(args, center, turn);
                case "plan_walk" -> planWalk(args, center, turn);
                default -> Map.of("error", "Unknown tool " + name);
            };
        } catch (ResponseStatusException e) {
            return Map.of("error", String.valueOf(e.getReason()));
        }
    }

    private Object searchPlaces(Map<String, Object> args, Coord center, Turn turn) {
        String query = args.get("query") == null ? "" : args.get("query").toString().trim();
        Set<String> kinds = strings(args.get("kinds")).stream()
                .filter(k -> Arrays.stream(PoiKind.values()).anyMatch(p -> p.id().equals(k)))
                .collect(Collectors.toSet());
        int radius = query.length() >= 2 ? 15_000 : 1_500;
        double[] box = box(center, radius);

        List<Place> found;
        if (query.length() >= 2) {
            found = places.findTop60BySearchNameContainingAndLatBetweenAndLonBetween(
                    PlannerService.normalize(query), box[0], box[1], box[2], box[3]);
        } else if (!kinds.isEmpty()) {
            found = places.findByLatBetweenAndLonBetweenAndKindIn(box[0], box[1], box[2], box[3], kinds);
        } else {
            found = places.findByLatBetweenAndLonBetween(box[0], box[1], box[2], box[3]);
        }
        if (query.length() >= 2 && !kinds.isEmpty()) {
            found = found.stream().filter(p -> kinds.contains(p.getKind())).toList();
        }
        Comparator<Place> order = query.length() >= 2
                ? Comparator.comparingDouble(p -> dist(center, p))
                : Comparator.comparingDouble(Place::getBaseScore).reversed();
        List<Place> top = found.stream().sorted(order).limit(8).toList();

        turn.places = top.stream().map(AssistantService::toStop).toList();
        return Map.of("places", top.stream().map(p -> Map.of(
                "id", p.getId(),
                "name", p.getName(),
                "kind", p.getKind(),
                "distance_m", Math.round(dist(center, p)),
                "has_wikipedia", p.getWikipedia() != null || p.getWikidata() != null)).toList());
    }

    private Object planWalk(Map<String, Object> args, Coord center, Turn turn) {
        String duration = switch (String.valueOf(args.getOrDefault("duration", "1h"))) {
            case "2h" -> "2h";
            case "3h+", "3h" -> "3h+";
            default -> "1h";
        };
        List<String> interests = strings(args.get("interests")).stream()
                .filter(i -> Set.of("architecture", "history", "coffee", "parks", "art", "food").contains(i))
                .toList();
        if (interests.isEmpty()) interests = List.of("architecture", "history");

        PlanResponse plan = planner.plan(new PlanRequest(center, duration, interests));
        turn.route = plan;
        turn.places = List.of(); // ruta se arată ca un card separat
        return Map.of(
                "total_minutes", plan.totalMinutes(),
                "stops", plan.stops().stream().map(s -> Map.of("name", s.name(), "kind", s.kind())).toList(),
                "note", "The app shows the user a button to open this route.");
    }

    // ---- Context ----

    /** De unde pornim: de la utilizator, dacă e în orașul ales; altfel din centrul orașului. */
    private static Coord startPoint(ChatRequest req) {
        Coord city = req.city().coord();
        Coord here = req.location();
        if (here != null && PlannerService.distance(
                here.latitude(), here.longitude(), city.latitude(), city.longitude()) <= SAME_CITY_M) {
            return here;
        }
        return city;
    }

    private static String systemPrompt(ChatRequest req) {
        String lang = LANGUAGES.getOrDefault(req.lang() == null ? "en" : req.lang(), "English");
        String now = ZonedDateTime.now(ZoneId.of("Europe/Bucharest"))
                .format(DateTimeFormatter.ofPattern("EEEE d MMMM yyyy, HH:mm", Locale.ENGLISH));
        boolean located = req.location() != null && startPoint(req) == req.location();
        return """
                You are Rovi, the friendly walking guide inside the Rovelo app (a red map-pin mascot).
                You help people explore cities on foot: suggest walks, nearby places and short stories about places.

                Rules:
                - Always reply in %s, in a warm, casual tone. Keep it short: 1-4 sentences, plain text, no markdown, no lists with symbols.
                - For any concrete place, use search_places first. Never invent places, addresses, opening hours or prices.
                  If a place isn't in the results, say you couldn't find it.
                - When the user asks for a walk or route, call plan_walk (duration 1h, 2h or 3h+; interests from:
                  architecture, history, coffee, parks, art, food), then summarize the stops in order in one or two sentences
                  and tell them they can open it with the button below your message.
                - You may share well-known general facts about famous places, but say so briefly if you are not sure.
                - Stay on topic (walks, places, the city). Politely decline anything unrelated.

                Context: the user is in %s. %s Now: %s.
                Place kinds: cafe, museum, gallery, park, garden, church, castle, theatre, monument, memorial,
                artwork, attraction, historic, restaurant, bar, market, viewpoint, square, fountain.
                """.formatted(lang, req.city().name(),
                located ? "Searches and walks start from the user's current location." :
                        "Searches and walks start from the city centre.",
                now);
    }

    /** Uneltele, în formatul OpenAI (JSON Schema pentru argumente). */
    private static final List<Map<String, Object>> TOOLS = List.of(
            tool("search_places",
                    "Find real places near the user (or in the whole city when searching by name). "
                            + "Use it before talking about any specific place.",
                    Map.of(
                            "query", Map.of("type", "string", "description", "Part of the place name, e.g. 'bastion'. Leave empty to browse by kind."),
                            "kinds", Map.of("type", "array", "items", Map.of("type", "string"),
                                    "description", "Optional place kinds, e.g. ['cafe','park']")),
                    List.of()),
            tool("plan_walk",
                    "Plan a walking route through real places, starting from the user. Returns the stops in order.",
                    Map.of(
                            "duration", Map.of("type", "string", "enum", List.of("1h", "2h", "3h+")),
                            "interests", Map.of("type", "array", "items", Map.of("type", "string",
                                    "enum", List.of("architecture", "history", "coffee", "parks", "art", "food")))),
                    List.of("duration", "interests")));

    private static Map<String, Object> tool(
            String name, String description, Map<String, Object> props, List<String> required) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("type", "object");
        params.put("properties", props);
        if (!required.isEmpty()) params.put("required", required);
        return Map.of("type", "function", "function", Map.of(
                "name", name, "description", description, "parameters", params));
    }

    // ---- Mici ajutoare ----

    /**
     * Butoanele de sub mesaj: doar locurile pe care Rovi le numește în text (cel mult 4).
     * Dacă nu numește niciunul (ex. „am găsit câteva cafenele”), primele 4 rezultate.
     */
    private static List<PlannedStop> mentioned(List<PlannedStop> found, String reply) {
        if (found.isEmpty()) return found;
        String text = PlannerService.normalize(reply);
        // OSM are uneori același loc de două ori (clădirea și zona din jur): un singur buton pe nume
        var seen = new java.util.HashSet<String>();
        List<PlannedStop> unique = found.stream()
                .filter(p -> seen.add(PlannerService.normalize(p.name())))
                .toList();
        List<PlannedStop> named = unique.stream()
                .filter(p -> text.contains(PlannerService.normalize(p.name())))
                .limit(4)
                .toList();
        return named.isEmpty() ? unique.stream().limit(4).toList() : named;
    }

    private static List<String> strings(Object value) {
        if (value instanceof List<?> list) {
            return list.stream().map(o -> String.valueOf(o).trim().toLowerCase(Locale.ROOT)).toList();
        }
        if (value instanceof String s && !s.isBlank()) {
            return Arrays.stream(s.split(",")).map(x -> x.trim().toLowerCase(Locale.ROOT)).toList();
        }
        return List.of();
    }

    private static double dist(Coord c, Place p) {
        return PlannerService.distance(c.latitude(), c.longitude(), p.getLat(), p.getLon());
    }

    private static double[] box(Coord c, int meters) {
        double dLat = meters / 111_320.0;
        double dLon = meters / (111_320.0 * Math.cos(Math.toRadians(c.latitude())));
        return new double[] {c.latitude() - dLat, c.latitude() + dLat, c.longitude() - dLon, c.longitude() + dLon};
    }

    private static PlannedStop toStop(Place p) {
        PoiKind kind = PoiKind.valueOf(p.getKind().toUpperCase(Locale.ROOT));
        return new PlannedStop(p.getId(), p.getName(), p.getKind(), new Coord(p.getLat(), p.getLon()), kind.visitMinutes);
    }
}
