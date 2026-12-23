package com.dyahan.core.p2p;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "p2p_orders")
public class P2POrder {

  @Id
  @Column(nullable = false, updatable = false)
  private UUID id;

  @Column(name = "owner_id", nullable = false, updatable = false)
  private UUID ownerId;

  @Column(name = "owner_nickname", nullable = false, updatable = false, length = 24)
  private String ownerNickname;

  @Column(updatable = false, length = 500)
  private String comment;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false, length = 16)
  private P2POrderSide side;

  @Column(name = "quantity_kum", nullable = false, updatable = false)
  private long quantityKum;

  @Column(name = "price_drub_minor", nullable = false, updatable = false)
  private long priceDrubMinor;

  @Column(name = "hold_id", nullable = false, updatable = false)
  private UUID holdId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 16)
  private P2POrderStatus status;

  @Column(name = "created_at", nullable = false, updatable = false)
  private OffsetDateTime createdAt;

  @Column(name = "expires_at", nullable = false, updatable = false)
  private OffsetDateTime expiresAt;

  @Column(name = "closed_at")
  private OffsetDateTime closedAt;

  protected P2POrder() {
    // Для JPA.
  }

  public P2POrder(
    UUID id,
    UUID ownerId,
    String ownerNickname,
    P2POrderSide side,
    long quantityKum,
    long priceDrubMinor,
    UUID holdId,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
  ) {
    this(
      id,
      ownerId,
      ownerNickname,
      null,
      side,
      quantityKum,
      priceDrubMinor,
      holdId,
      createdAt,
      expiresAt
    );
  }

  public P2POrder(
    UUID id,
    UUID ownerId,
    String ownerNickname,
    String comment,
    P2POrderSide side,
    long quantityKum,
    long priceDrubMinor,
    UUID holdId,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
  ) {
    this.id = Objects.requireNonNull(id, "Не указан ID заявки");
    this.ownerId = Objects.requireNonNull(ownerId, "Не указан владелец заявки");
    this.ownerNickname = Objects.requireNonNull(
      ownerNickname,
      "Не указано имя владельца заявки"
    );
    if (comment != null && comment.length() > 500) {
      throw new IllegalArgumentException(
        "Комментарий заявки не должен превышать 500 символов"
      );
    }
    this.comment = comment;
    this.side = Objects.requireNonNull(side, "Не указана сторона заявки");
    this.holdId = Objects.requireNonNull(holdId, "Не указан резерв заявки");
    this.createdAt = Objects.requireNonNull(createdAt, "Не указано время создания");
    this.expiresAt = Objects.requireNonNull(expiresAt, "Не указан срок заявки");

    if (quantityKum <= 0 || priceDrubMinor <= 0) {
      throw new IllegalArgumentException(
        "Количество КУМ и цена должны быть положительными"
      );
    }

    if (!expiresAt.isAfter(createdAt)) {
      throw new IllegalArgumentException(
        "Срок заявки должен быть позже времени создания"
      );
    }

    Math.multiplyExact(quantityKum, priceDrubMinor);
    this.quantityKum = quantityKum;
    this.priceDrubMinor = priceDrubMinor;
    this.status = P2POrderStatus.OPEN;
  }

  public long getTotalDrubMinor() {
    return Math.multiplyExact(quantityKum, priceDrubMinor);
  }

  public void fill(OffsetDateTime now) {
    close(P2POrderStatus.FILLED, now);
  }

  public void cancel(OffsetDateTime now) {
    close(P2POrderStatus.CANCELLED, now);
  }

  public void expire(OffsetDateTime now) {
    close(P2POrderStatus.EXPIRED, now);
  }

  private void close(P2POrderStatus targetStatus, OffsetDateTime now) {
    Objects.requireNonNull(now, "Не указано время закрытия");

    if (status != P2POrderStatus.OPEN) {
      throw new IllegalStateException("Заявка уже закрыта");
    }

    if (now.isBefore(createdAt)) {
      throw new IllegalArgumentException(
        "Время закрытия не может быть раньше создания"
      );
    }

    status = targetStatus;
    closedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getOwnerId() {
    return ownerId;
  }

  public String getOwnerNickname() {
    return ownerNickname;
  }

  public String getComment() {
    return comment;
  }

  public P2POrderSide getSide() {
    return side;
  }

  public long getQuantityKum() {
    return quantityKum;
  }

  public long getPriceDrubMinor() {
    return priceDrubMinor;
  }

  public UUID getHoldId() {
    return holdId;
  }

  public P2POrderStatus getStatus() {
    return status;
  }

  public OffsetDateTime getCreatedAt() {
    return createdAt;
  }

  public OffsetDateTime getExpiresAt() {
    return expiresAt;
  }

  public OffsetDateTime getClosedAt() {
    return closedAt;
  }
}
