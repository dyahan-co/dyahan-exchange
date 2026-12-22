package com.dyahan.core.p2p;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "p2p_trades")
public class P2PTrade {

  @Id
  @Column(nullable = false, updatable = false)
  private UUID id;

  @Column(name = "order_id", nullable = false, updatable = false)
  private UUID orderId;

  @Column(name = "seller_id", nullable = false, updatable = false)
  private UUID sellerId;

  @Column(name = "buyer_id", nullable = false, updatable = false)
  private UUID buyerId;

  @Column(name = "quantity_kum", nullable = false, updatable = false)
  private long quantityKum;

  @Column(name = "price_drub_minor", nullable = false, updatable = false)
  private long priceDrubMinor;

  @Column(name = "total_drub_minor", nullable = false, updatable = false)
  private long totalDrubMinor;

  @Column(name = "settlement_transaction_id", nullable = false, updatable = false)
  private UUID settlementTransactionId;

  @Column(name = "settled_at", nullable = false, updatable = false)
  private OffsetDateTime settledAt;

  protected P2PTrade() {
    // Для JPA.
  }

  public P2PTrade(
    UUID id,
    UUID orderId,
    UUID sellerId,
    UUID buyerId,
    long quantityKum,
    long priceDrubMinor,
    long totalDrubMinor,
    UUID settlementTransactionId,
    OffsetDateTime settledAt
  ) {
    this.id = Objects.requireNonNull(id);
    this.orderId = Objects.requireNonNull(orderId);
    this.sellerId = Objects.requireNonNull(sellerId);
    this.buyerId = Objects.requireNonNull(buyerId);
    this.settlementTransactionId = Objects.requireNonNull(settlementTransactionId);
    this.settledAt = Objects.requireNonNull(settledAt);

    if (sellerId.equals(buyerId)
      || quantityKum <= 0
      || priceDrubMinor <= 0
      || totalDrubMinor != Math.multiplyExact(quantityKum, priceDrubMinor)) {
      throw new IllegalArgumentException("Некорректные параметры сделки P2P");
    }

    this.quantityKum = quantityKum;
    this.priceDrubMinor = priceDrubMinor;
    this.totalDrubMinor = totalDrubMinor;
  }

  public UUID getId() {
    return id;
  }

  public UUID getOrderId() {
    return orderId;
  }

  public UUID getSellerId() {
    return sellerId;
  }

  public UUID getBuyerId() {
    return buyerId;
  }

  public long getQuantityKum() {
    return quantityKum;
  }

  public long getPriceDrubMinor() {
    return priceDrubMinor;
  }

  public long getTotalDrubMinor() {
    return totalDrubMinor;
  }

  public UUID getSettlementTransactionId() {
    return settlementTransactionId;
  }

  public OffsetDateTime getSettledAt() {
    return settledAt;
  }
}
