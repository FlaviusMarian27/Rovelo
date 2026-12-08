package ro.rovelo.backend.assistant;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import ro.rovelo.backend.assistant.AssistantDtos.ChatRequest;
import ro.rovelo.backend.assistant.AssistantDtos.ChatResponse;
import ro.rovelo.backend.assistant.AssistantDtos.RecognizeRequest;
import ro.rovelo.backend.assistant.AssistantDtos.RecognizeResponse;
import ro.rovelo.backend.assistant.AssistantDtos.ReplanRequest;
import ro.rovelo.backend.assistant.AssistantDtos.ReplanResponse;
import ro.rovelo.backend.assistant.AssistantDtos.StoryRequest;
import ro.rovelo.backend.assistant.AssistantDtos.StoryResponse;

/**
 * POST /api/assistant/chat — vorbești cu Rovi (merge și pentru guest).
 *   { messages: [{role, text}], city: {name, coord}, location?: coord, lang: "ro" }
 *   → { reply, route?: {stops, totalMinutes}, places?: [...] }
 * POST /api/assistant/recognize — ce clădire e în poză (RecognizeService).
 * POST /api/assistant/replan — Rovi alege ce opriri scoatem când ești în urmă (ReplanService).
 * POST /api/assistant/story — povestea unui loc (Place story), vezi StoryService.
 * Limită simplă: câteva mesaje pe minut de pe același IP, ca să nu consumăm cota gratuită a modelului.
 */
@RestController
public class AssistantController {

    private static final int PER_MINUTE = 8;

    private record Window(long minute, int count) {}

    private final AssistantService assistant;
    private final StoryService stories;
    private final ReplanService replans;
    private final RecognizeService recognizer;
    private final Map<String, Window> usage = new ConcurrentHashMap<>();

    public AssistantController(AssistantService assistant, StoryService stories, ReplanService replans,
            RecognizeService recognizer) {
        this.assistant = assistant;
        this.stories = stories;
        this.replans = replans;
        this.recognizer = recognizer;
    }

    @PostMapping("/api/assistant/chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest req, HttpServletRequest http) {
        limit(http);
        return assistant.chat(req);
    }

    /** POST /api/assistant/story { id, lang, city? } → { story, tip?, source: wikipedia|ai } */
    @PostMapping("/api/assistant/story")
    public StoryResponse story(@Valid @RequestBody StoryRequest req, HttpServletRequest http) {
        StoryResponse cached = stories.cached(req);
        if (cached != null) return cached; // deja scrisă: nu consumă din limită
        limit(http);
        return stories.story(req);
    }

    /** POST /api/assistant/replan { lateMin, stops:[{id,name,kind,visitMinutes,savesMinutes}], interests, lang } → { remove, reason } */
    @PostMapping("/api/assistant/replan")
    public ReplanResponse replan(@Valid @RequestBody ReplanRequest req, HttpServletRequest http) {
        limit(http);
        return replans.replan(req);
    }

    /** POST /api/assistant/recognize { image (base64 JPEG), location?, city, lang } → { place } sau 404 */
    @PostMapping("/api/assistant/recognize")
    public RecognizeResponse recognize(@Valid @RequestBody RecognizeRequest req, HttpServletRequest http) {
        limit(http);
        return recognizer.recognize(req);
    }

    private void limit(HttpServletRequest http) {
        long minute = Instant.now().getEpochSecond() / 60;
        Window w = usage.merge(http.getRemoteAddr(), new Window(minute, 1),
                (old, now) -> old.minute() == minute ? new Window(minute, old.count() + 1) : now);
        if (w.count() > PER_MINUTE) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "The assistant is busy. Try again in a minute.");
        }
    }
}
