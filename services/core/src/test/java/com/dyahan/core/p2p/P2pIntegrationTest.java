package com.dyahan.core.p2p;

import com.dyahan.core.user.UserRegistrationService;
import com.dyahan.core.user.api.RegisterRequest;
import com.dyahan.core.wallet.WalletService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class P2pIntegrationTest {
  @Autowired private P2pService p2p;
  @Autowired private UserRegistrationService registration;
  @Autowired private WalletService wallet;

  private UUID player() {
    return registration.register(new RegisterRequest("p2p_" + UUID.randomUUID().toString().substring(0, 12),
      "password123", true)).userId();
  }

  @Test
  void settlesOnlyAfterBothConfirmAndReplaysRequests() {
    UUID seller = player(), buyer = player(), key = UUID.randomUUID();
    var offer = p2p.create(seller, key, "SELL", 10, 42, "");
    assertEquals(offer.id(), p2p.create(seller, key, "SELL", 10, 42, "").id());
    assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> p2p.create(seller, key, "SELL", 11, 42, ""));
    assertEquals(10, wallet.getKumSnapshot(seller).heldMinor());
    var trade = p2p.take(buyer, offer.id());
    assertEquals(trade.id(), p2p.take(buyer, offer.id()).id());
    assertEquals(420, wallet.getSnapshot(buyer, "DRUB").heldMinor());
    assertEquals("ACTIVE", p2p.confirm(seller, trade.id()).status());
    assertEquals("COMPLETED", p2p.confirm(buyer, trade.id()).status());
    assertEquals("COMPLETED", p2p.confirm(buyer, trade.id()).status());
    assertEquals(90, wallet.getKumSnapshot(seller).balanceMinor());
    assertEquals(110, wallet.getKumSnapshot(buyer).balanceMinor());
    assertEquals(1620, wallet.getSnapshot(seller, "DRUB").balanceMinor());
    assertEquals(780, wallet.getSnapshot(buyer, "DRUB").balanceMinor());
    assertEquals(0, wallet.getKumSnapshot(seller).heldMinor());
  }

  @Test
  void cancelsBuyOfferAndReleasesBothReserves() {
    UUID buyer = player(), seller = player();
    var offer = p2p.create(buyer, UUID.randomUUID(), "BUY", 2, 40, "");
    var trade = p2p.take(seller, offer.id());
    assertEquals("CANCELLED", p2p.cancelTrade(seller, trade.id()).status());
    assertEquals(0, wallet.getKumSnapshot(seller).heldMinor());
    assertEquals(0, wallet.getSnapshot(buyer, "DRUB").heldMinor());
    assertThrows(IllegalArgumentException.class, () -> p2p.tradeFor(UUID.randomUUID(), trade.id()));
  }
}
