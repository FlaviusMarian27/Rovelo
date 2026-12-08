package ro.rovelo.backend.assistant;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Clientul pentru modelul AI, prin API-ul "compatibil OpenAI" (POST {base}/chat/completions).
 * Îl au Gemini, GitHub Models, Groq, Ollama, OpenAI…: furnizorul se schimbă din backend/.env
 * (AI_BASE_URL, AI_API_KEY, AI_MODEL), fără cod nou. Cheia stă doar aici, pe server.
 *
 * Mesajele și răspunsurile sunt Map-uri simple (formatul JSON al API-ului), ca să nu legăm
 * codul de un SDK anume.
 *
 * AI_MODEL poate fi o listă separată prin virgulă: dacă un model e ocupat (429 / 5xx, des pe
 * nivelul gratuit) sau nu există (404), încercăm următorul.
 */
@Component
public class AiClient {

    private static final Logger log = LoggerFactory.getLogger(AiClient.class);

    private final String baseUrl;
    private final String apiKey;
    private final List<String> models;
    private final RestClient http;
    private final JsonMapper json = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    public AiClient(
            @Value("${rovelo.ai.base-url}") String baseUrl,
            @Value("${rovelo.ai.api-key:}") String apiKey,
            @Value("${rovelo.ai.model}") String model,
            @Value("${rovelo.ai.timeout-seconds:12}") int timeoutSeconds) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.models = java.util.Arrays.stream(model.split(","))
                .map(String::trim)
                .filter(m -> !m.isEmpty())
                .toList();
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        // un model care tace prea mult e probabil aglomerat: trecem la următorul
        factory.setReadTimeout(Duration.ofSeconds(Math.max(5, timeoutSeconds)));
        this.http = RestClient.builder().requestFactory(factory).build();
    }

    public boolean configured() {
        return !apiKey.isEmpty();
    }

    /**
     * Un pas din conversație: trimite mesajele (și uneltele pe care le poate folosi modelul)
     * și întoarce mesajul modelului: {"role":"assistant","content":…,"tool_calls":[…]}.
     */
    public Map<String, Object> complete(List<Map<String, Object>> messages, List<Map<String, Object>> tools) {
        if (!configured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The assistant isn't set up yet.");
        }
        ResponseStatusException last =
                new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The assistant is unavailable right now.");
        for (String model : models) {
            try {
                return completeWith(model, messages, tools);
            } catch (RestClientResponseException e) {
                int status = e.getStatusCode().value();
                log.warn("AI {} → {}: {}", model, status, shorten(e.getResponseBodyAsString()));
                boolean tryNext = status == 429 || status == 404 || status >= 500;
                if (!tryNext) break; // ex. cheie greșită: celelalte modele n-ar merge nici ele
                last = status == 429
                        ? new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "The assistant is busy. Try again in a minute.")
                        : new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The assistant is unavailable right now.");
            } catch (RestClientException | JacksonException | IllegalStateException | ClassCastException e) {
                log.warn("AI {} failed: {}", model, shorten(e.getMessage()));
            }
        }
        throw last;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> completeWith(
            String model, List<Map<String, Object>> messages, List<Map<String, Object>> tools) {
        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        if (!tools.isEmpty()) {
            body.put("tools", tools);
            body.put("tool_choice", "auto");
        }
        body.put("temperature", 0.4);
        String raw = http.post()
                .uri(baseUrl + "/chat/completions")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(json.writeValueAsString(body))
                .retrieve()
                .body(String.class);
        // Gemini întoarce uneori eroarea ca listă JSON ([{ "error": … }]) cu status 200
        Object parsed = json.readValue(raw, Object.class);
        if (parsed instanceof List<?> list && !list.isEmpty()) parsed = list.get(0);
        Map<String, Object> res = (Map<String, Object>) parsed;
        if (res.get("error") instanceof Map<?, ?> err) {
            throw new IllegalStateException("model error: " + err.get("message"));
        }
        List<Map<String, Object>> choices = (List<Map<String, Object>>) res.get("choices");
        if (choices == null || choices.isEmpty()) throw new IllegalStateException("no choices");
        return (Map<String, Object>) choices.get(0).get("message");
    }

    public String toJson(Object value) {
        return json.writeValueAsString(value);
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> parseArgs(Object arguments) {
        if (arguments instanceof Map<?, ?> m) return (Map<String, Object>) m;
        if (arguments == null || arguments.toString().isBlank()) return Map.of();
        try {
            return json.readValue(arguments.toString(), Map.class);
        } catch (JacksonException e) {
            return Map.of();
        }
    }

    private static String shorten(String s) {
        return s == null ? "" : s.length() > 300 ? s.substring(0, 300) + "…" : s;
    }
}
