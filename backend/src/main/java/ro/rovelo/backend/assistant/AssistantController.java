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

/**
 * POST /api/assistant/chat — vorbești cu Rovi (merge și pentru guest).
 *   { messages: [{role, text}], city: {name, coord}, location?: coord, lang: "ro" }
 *   → { reply, route?: {stops, totalMinutes}, places?: [...] }
 * Limită simplă: câteva mesaje pe minut de pe același IP, ca să nu consumăm cota gratuită a modelului.
 */
@RestController
public class AssistantController {

    private static final int PER_MINUTE = 8;

    private record Window(long minute, int count) {}

    private final AssistantService assistant;
    private final Map<String, Window> usage = new ConcurrentHashMap<>();

    public AssistantController(AssistantService assistant) {
        this.assistant = assistant;
    }

    @PostMapping("/api/assistant/chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest req, HttpServletRequest http) {
        long minute = Instant.now().getEpochSecond() / 60;
        Window w = usage.merge(http.getRemoteAddr(), new Window(minute, 1),
                (old, now) -> old.minute() == minute ? new Window(minute, old.count() + 1) : now);
        if (w.count() > PER_MINUTE) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "The assistant is busy. Try again in a minute.");
        }
        return assistant.chat(req);
    }
}
