package ro.rovelo.backend.assistant;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import ro.rovelo.backend.planner.PlannerDtos.Coord;
import ro.rovelo.backend.planner.PlannerDtos.PlanResponse;
import ro.rovelo.backend.planner.PlannerDtos.PlannedStop;

/** Ce primește și ce trimite POST /api/assistant/chat. */
public final class AssistantDtos {

    private AssistantDtos() {}

    /** Un mesaj din conversație, așa cum îl vede aplicația. */
    public record Message(
            @NotNull @Pattern(regexp = "user|assistant") String role,
            @NotBlank @Size(max = 2000) String text) {}

    /** Orașul ales în aplicație (pentru start și context). */
    public record City(@NotBlank @Size(max = 80) String name, @NotNull @Valid Coord coord) {}

    public record ChatRequest(
            @NotEmpty @Size(max = 40) List<@NotNull @Valid Message> messages,
            @NotNull @Valid City city,
            @Valid Coord location, // GPS-ul, dacă l-a dat aplicația
            @Pattern(regexp = "[a-z]{2}") String lang) {}

    /**
     * reply = textul lui Rovi; route = plimbarea făcută acum (dacă a făcut una);
     * places = locurile despre care vorbește (aplicația le arată ca butoane).
     */
    public record ChatResponse(String reply, PlanResponse route, List<PlannedStop> places) {}

    /** POST /api/assistant/story: povestea unui loc din `places`. */
    public record StoryRequest(
            @NotBlank @Size(max = 40) String id,
            @NotBlank @Pattern(regexp = "[a-z]{2}") String lang,
            @Size(max = 80) String city) {}

    /** source: "wikipedia" (scrisă din articol) sau "ai" (fără sursă, doar ce e locul). */
    public record StoryResponse(String story, String tip, String source) {}
}
