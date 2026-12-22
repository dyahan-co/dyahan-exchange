package com.dyahan.core.p2p;

import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class P2PTradeTest {

  @Test
  void storesAnImmutableSettledTrade() {
    UUID sellerId = UUID.randomUUID();
    UUID buyerId = UUID.randomUUID();
    UUID transactionId = UUID.randomUUID();
    OffsetDateTime settledAt = OffsetDateTime.now();

    P2PTrade trade = new P2PTrade(
      UUID.randomUUID(),
      UUID.randomUUID(),
      sellerId,
      buyerId,
      3,
      4_250,
      12_750,
      transactionId,
      settledAt
    );

    assertNotNull(trade.getId());
    assertNotNull(trade.getOrderId());
    assertEquals(sellerId, trade.getSellerId());
    assertEquals(buyerId, trade.getBuyerId());
    assertEquals(3, trade.getQuantityKum());
    assertEquals(4_250, trade.getPriceDrubMinor());
    assertEquals(12_750, trade.getTotalDrubMinor());
    assertEquals(transactionId, trade.getSettlementTransactionId());
    assertEquals(settledAt, trade.getSettledAt());
  }

  @Test
  void rejectsSelfTradeAndUnbalancedTradeTotal() {
    UUID sameUser = UUID.randomUUID();
    assertThrows(
      IllegalArgumentException.class,
      () -> new P2PTrade(
        UUID.randomUUID(),
        UUID.randomUUID(),
        sameUser,
        sameUser,
        1,
        100,
        100,
        UUID.randomUUID(),
        OffsetDateTime.now()
      )
    );

    assertThrows(
      IllegalArgumentException.class,
      () -> new P2PTrade(
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        2,
        100,
        199,
        UUID.randomUUID(),
        OffsetDateTime.now()
      )
    );
  }
}
