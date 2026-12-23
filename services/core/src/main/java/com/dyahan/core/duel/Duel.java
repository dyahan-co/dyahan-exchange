package com.dyahan.core.duel;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "duels")
public class Duel {

  public static final String WAITING = "WAITING";
  public static final String ANSWERING = "ANSWERING";
  public static final String VOTING = "VOTING";
  public static final String SETTLED = "SETTLED";
  public static final String CANCELLED = "CANCELLED";

  public static final String SIDE_A = "A";
  public static final String SIDE_B = "B";
  public static final String DRAW = "DRAW";

  @Id
  @Column(nullable = false, updatable = false)
  private UUID id;

  @Column(name = "player_a_id", nullable = false, updatable = false)
  private UUID playerAId;

  @Column(name = "player_b_id")
  private UUID playerBId;

  @Column(name = "hold_a_id", nullable = false, updatable = false)
  private UUID holdAId;

  @Column(name = "hold_b_id")
  private UUID holdBId;

  @Column(name = "question_id")
  private UUID questionId;

  @Column(name = "image_url", nullable = false, updatable = false, length = 240)
  private String imageUrl;

  @Column(name = "answer_a", length = 280)
  private String answerA;

  @Column(name = "answer_b", length = 280)
  private String answerB;

  @Column(nullable = false, length = 20)
  private String status;

  @Column(name = "created_at", nullable = false, updatable = false)
  private OffsetDateTime createdAt;

  @Column(name = "answer_deadline")
  private OffsetDateTime answerDeadline;

  @Column(name = "voting_deadline")
  private OffsetDateTime votingDeadline;

  @Column(name = "votes_a", nullable = false)
  private int votesA;

  @Column(name = "votes_b", nullable = false)
  private int votesB;

  @Column(name = "winner_side", length = 10)
  private String winnerSide;

  @Column(name = "settled_at")
  private OffsetDateTime settledAt;

  @Column(name = "settlement_transaction_id")
  private UUID settlementTransactionId;

  protected Duel() {
    // Для JPA.
  }

  public Duel(
    UUID id,
    UUID playerAId,
    UUID holdAId,
    UUID questionId,
    String imageUrl,
    OffsetDateTime createdAt,
    OffsetDateTime queueDeadline
  ) {
    this.id = Objects.requireNonNull(id);
    this.playerAId = Objects.requireNonNull(playerAId);
    this.holdAId = Objects.requireNonNull(holdAId);
    this.questionId = Objects.requireNonNull(questionId);
    this.imageUrl = requireText(imageUrl, "Изображение не задано");
    this.createdAt = Objects.requireNonNull(createdAt);
    this.answerDeadline = Objects.requireNonNull(queueDeadline);
    this.status = WAITING;
  }

  public void match(UUID playerId, UUID holdId, OffsetDateTime deadline) {
    Objects.requireNonNull(playerId);
    Objects.requireNonNull(holdId);
    Objects.requireNonNull(deadline);

    if (!WAITING.equals(status) || playerBId != null) {
      throw new IllegalStateException("Дуэль больше не ожидает соперника");
    }

    if (playerAId.equals(playerId)) {
      throw new IllegalArgumentException("Игрок не может быть соперником самому себе");
    }

    playerBId = playerId;
    holdBId = holdId;
    answerDeadline = deadline;
    status = ANSWERING;
  }

  public boolean submitAnswer(UUID userId, String answer, OffsetDateTime now, OffsetDateTime voteDeadline) {
    Objects.requireNonNull(userId);
    Objects.requireNonNull(now);
    Objects.requireNonNull(voteDeadline);

    if (!ANSWERING.equals(status)) {
      throw new IllegalStateException("Раунд не принимает ответы");
    }

    if (!now.isBefore(answerDeadline)) {
      throw new IllegalStateException("Время для ответа истекло");
    }

    if (playerAId.equals(userId)) {
      if (answerA != null) {
        if (answerA.equals(answer)) return false;
        throw new IllegalStateException("Ответ уже отправлен");
      }
      answerA = answer;
    } else if (playerBId != null && playerBId.equals(userId)) {
      if (answerB != null) {
        if (answerB.equals(answer)) return false;
        throw new IllegalStateException("Ответ уже отправлен");
      }
      answerB = answer;
    } else {
      throw new IllegalArgumentException("Только участники могут отправлять ответы");
    }

    if (answerA != null && answerB != null) {
      status = VOTING;
      votingDeadline = voteDeadline;
      return true;
    }

    return false;
  }

  public void settle(
    String resultSide,
    int totalVotesA,
    int totalVotesB,
    UUID transactionId,
    OffsetDateTime now
  ) {
    Objects.requireNonNull(resultSide);
    Objects.requireNonNull(now);

    if (!ANSWERING.equals(status) && !VOTING.equals(status)) {
      throw new IllegalStateException("Дуэль уже завершена");
    }

    if (!SIDE_A.equals(resultSide) && !SIDE_B.equals(resultSide) && !DRAW.equals(resultSide)) {
      throw new IllegalArgumentException("Неизвестный результат дуэли");
    }

    if (totalVotesA < 0 || totalVotesB < 0) {
      throw new IllegalArgumentException("Число голосов не может быть отрицательным");
    }

    this.status = SETTLED;
    this.winnerSide = resultSide;
    this.votesA = totalVotesA;
    this.votesB = totalVotesB;
    this.settlementTransactionId = transactionId;
    this.settledAt = now;
  }

  public void cancel(OffsetDateTime now) {
    Objects.requireNonNull(now);

    if (!WAITING.equals(status)) {
      throw new IllegalStateException("Отменить можно только поиск соперника");
    }

    status = CANCELLED;
    settledAt = now;
  }

  public boolean isDue(OffsetDateTime now) {
    if (WAITING.equals(status) || ANSWERING.equals(status)) {
      return answerDeadline != null && !now.isBefore(answerDeadline);
    }

    return VOTING.equals(status)
      && votingDeadline != null
      && !now.isBefore(votingDeadline);
  }

  public String sideFor(UUID userId) {
    if (playerAId.equals(userId)) return SIDE_A;
    if (playerBId != null && playerBId.equals(userId)) return SIDE_B;
    return null;
  }

  private static String requireText(String value, String message) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(message);
    }
    return value;
  }

  public UUID getId() { return id; }
  public UUID getPlayerAId() { return playerAId; }
  public UUID getPlayerBId() { return playerBId; }
  public UUID getHoldAId() { return holdAId; }
  public UUID getHoldBId() { return holdBId; }
  public UUID getQuestionId() { return questionId; }
  public String getImageUrl() { return imageUrl; }
  public String getAnswerA() { return answerA; }
  public String getAnswerB() { return answerB; }
  public String getStatus() { return status; }
  public OffsetDateTime getCreatedAt() { return createdAt; }
  public OffsetDateTime getAnswerDeadline() { return answerDeadline; }
  public OffsetDateTime getVotingDeadline() { return votingDeadline; }
  public int getVotesA() { return votesA; }
  public int getVotesB() { return votesB; }
  public String getWinnerSide() { return winnerSide; }
  public OffsetDateTime getSettledAt() { return settledAt; }
  public UUID getSettlementTransactionId() { return settlementTransactionId; }
}
