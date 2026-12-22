package com.dyahan.core.p2p;

import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class P2POrderTest {

  private final OffsetDateTime createdAt =
    OffsetDateTime.parse("2026-01-01T00:00:00Z");

  @Test
  void calculatesExactDrubTotalAndMovesThroughTerminalStates() {
    P2POrder order = order();

    assertEquals(2_100L, order.getTotalDrubMinor());
    assertEquals(P2POrderStatus.OPEN, order.getStatus());

    order.fill(createdAt.plusMinutes(1));

    assertEquals(P2POrderStatus.FILLED, order.getStatus());
    assertEquals(createdAt.plusMinutes(1), order.getClosedAt());
  }

  @Test
  void rejectsInvalidAmountsAndOverflow() {
    assertThrows(
      IllegalArgumentException.class,
      () -> new P2POrder(
        UUID.randomUUID(),
        UUID.randomUUID(),
        "owner",
        P2POrderSide.SELL_KUM,
        0,
        100,
        UUID.randomUUID(),
        createdAt,
        createdAt.plusHours(1)
      )
    );

    assertThrows(
      ArithmeticException.class,
      () -> new P2POrder(
        UUID.randomUUID(),
        UUID.randomUUID(),
        "owner",
        P2POrderSide.SELL_KUM,
        Long.MAX_VALUE,
        2,
        UUID.randomUUID(),
        createdAt,
        createdAt.plusHours(1)
      )
    );
  }

  @Test
  void rejectsInvalidCloseTransitions() {
    P2POrder order = order();

    assertThrows(
      IllegalArgumentException.class,
      () -> order.cancel(createdAt.minusNanos(1))
    );

    order.cancel(createdAt);
    assertEquals(P2POrderStatus.CANCELLED, order.getStatus());

    assertThrows(
      IllegalStateException.class,
      () -> order.expire(createdAt.plusMinutes(1))
    );
  }

  private P2POrder order() {
    return new P2POrder(
      UUID.randomUUID(),
      UUID.randomUUID(),
      "owner",
      P2POrderSide.SELL_KUM,
      5,
      420,
      UUID.randomUUID(),
      createdAt,
      createdAt.plusHours(24)
    );
  }
}
