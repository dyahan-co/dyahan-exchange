package com.dyahan.core.duel;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "duel_votes")
public class DuelVote {

  @Id
  @Column(nullable = false, updatable = false)
  private UUID id;

  @Column(name = "duel_id", nullable = false, updatable = false)
  private UUID duelId;

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Column(name = "hold_id", nullable = false, updatable = false)
  private UUID holdId;

  @Column(nullable = false, length = 1, updatable = false)
  private String side;

  @Column(name = "created_at", nullable = false, updatable = false)
  private OffsetDateTime createdAt;

  protected DuelVote() {
    // Для JPA.
  }

  public DuelVote(
    UUID id,
    UUID duelId,
    UUID userId,
    UUID holdId,
    String side,
    OffsetDateTime createdAt
  ) {
    this.id = Objects.requireNonNull(id);
    this.duelId = Objects.requireNonNull(duelId);
    this.userId = Objects.requireNonNull(userId);
    this.holdId = Objects.requireNonNull(holdId);
    this.createdAt = Objects.requireNonNull(createdAt);

    if (!Duel.SIDE_A.equals(side) && !Duel.SIDE_B.equals(side)) {
      throw new IllegalArgumentException("Голос должен быть за сторону A или B");
    }

    this.side = side;
  }

  public UUID getId() { return id; }
  public UUID getDuelId() { return duelId; }
  public UUID getUserId() { return userId; }
  public UUID getHoldId() { return holdId; }
  public String getSide() { return side; }
  public OffsetDateTime getCreatedAt() { return createdAt; }
}
