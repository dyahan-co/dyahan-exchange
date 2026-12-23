package com.dyahan.core.duel.api;

import com.dyahan.core.duel.DuelService;
import com.dyahan.core.user.api.CurrentUserResolver;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/duels")
public class DuelController {

  private final DuelService duelService;
  private final CurrentUserResolver currentUserResolver;

  public DuelController(
    DuelService duelService,
    CurrentUserResolver currentUserResolver
  ) {
    this.duelService = duelService;
    this.currentUserResolver = currentUserResolver;
  }

  @GetMapping("/active")
  public ResponseEntity<DuelService.DuelResponse> active(
    @RequestHeader(value = "Authorization", required = false) String authorization
  ) {
    UUID userId = currentUserResolver.requireUserId(authorization);
    DuelService.DuelResponse duel = duelService.active(userId);
    return duel == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(duel);
  }

  @GetMapping("/open")
  public List<DuelService.DuelSummary> openDuels(
    @RequestHeader(value = "Authorization", required = false) String authorization
  ) {
    currentUserResolver.requireUserId(authorization);
    return duelService.openDuels();
  }

  @PostMapping("/queue")
  public DuelService.DuelResponse joinQueue(
    @RequestHeader(value = "Authorization", required = false) String authorization
  ) {
    return duelService.joinQueue(currentUserResolver.requireUserId(authorization));
  }

  @PostMapping("/queue/cancel")
  public DuelService.DuelResponse cancelQueue(
    @RequestHeader(value = "Authorization", required = false) String authorization
  ) {
    return duelService.cancelQueue(currentUserResolver.requireUserId(authorization));
  }

  @GetMapping("/{duelId}")
  public DuelService.DuelResponse get(
    @RequestHeader(value = "Authorization", required = false) String authorization,
    @PathVariable UUID duelId
  ) {
    return duelService.get(currentUserResolver.requireUserId(authorization), duelId);
  }

  @PostMapping("/{duelId}/answers")
  public DuelService.DuelResponse answer(
    @RequestHeader(value = "Authorization", required = false) String authorization,
    @PathVariable UUID duelId,
    @Valid @RequestBody AnswerRequest request
  ) {
    return duelService.submitAnswer(
      currentUserResolver.requireUserId(authorization),
      duelId,
      request.answer()
    );
  }

  @PostMapping("/{duelId}/votes")
  public DuelService.DuelResponse vote(
    @RequestHeader(value = "Authorization", required = false) String authorization,
    @PathVariable UUID duelId,
    @Valid @RequestBody VoteRequest request
  ) {
    return duelService.vote(
      currentUserResolver.requireUserId(authorization),
      duelId,
      request.side()
    );
  }

  public record AnswerRequest(
    @NotBlank @Size(max = 280) String answer
  ) {
  }

  public record VoteRequest(
    @NotBlank @Size(max = 1) String side
  ) {
  }
}
