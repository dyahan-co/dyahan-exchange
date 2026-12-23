package com.dyahan.core.bank;

import com.dyahan.core.user.UserRegistrationService;
import com.dyahan.core.user.api.RegisterRequest;
import com.dyahan.core.wallet.WalletService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = "bank.demo-reset-enabled=true")
class BankIntegrationTest {
  @Autowired BankService bank;
  @Autowired UserRegistrationService registration;
  @Autowired WalletService wallet;
  @Autowired com.dyahan.core.wallet.WalletHistoryService history;
  @Autowired JdbcTemplate db;
  @Autowired org.springframework.web.context.WebApplicationContext web;
  @Autowired com.dyahan.core.p2p.P2pService p2p;
  @Autowired com.dyahan.core.roulette.RouletteService roulette;
  @Autowired com.dyahan.core.guess.GuessGameService guess;

  private UUID player() {
    return registration.register(new RegisterRequest("bank_" + UUID.randomUUID().toString().substring(0, 12),
      "password123", true)).userId();
  }

  private void emptyWallet(UUID user) {
    // Test fixture only.
    db.update("UPDATE accounts SET balance_minor=0, version=version+1 WHERE owner_id=? AND currency='KUM'", user);
  }

  @Test
  void historyContainsOnlyThePlayersPostings() {
    UUID user = player(), other = player();
    emptyWallet(user);
    var loan = bank.issue(user, UUID.randomUUID());
    bank.repay(user, loan.id());
    var entries = history.recent(user, 0);
    assertTrue(entries.stream().anyMatch(e -> e.type().equals("LOAN_ISSUE") && e.deltaMinor().equals("10")));
    assertTrue(entries.stream().anyMatch(e -> e.type().equals("LOAN_REPAY") && e.deltaMinor().equals("-10")));
    assertTrue(history.recent(other, 0).stream().noneMatch(e ->
      entries.stream().anyMatch(own -> own.id().equals(e.id()))));
    assertTrue(history.recent(user, 100).isEmpty());
  }

  @Test
  void historyRequiresAuthentication() throws Exception {
    var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup(web).build();
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/wallet/history"))
      .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized());
  }

  @Test
  void issuesAndRepaysExactlyOnce() {
    UUID user = player(), key = UUID.randomUUID();
    assertThrows(ResponseStatusException.class, () -> bank.issue(user, key));
    emptyWallet(user);
    var loan = bank.issue(user, key);
    assertEquals("ACTIVE", loan.status());
    assertEquals(10, wallet.getKumSnapshot(user).balanceMinor());
    assertEquals(loan.id(), bank.issue(user, key).id());
    assertThrows(ResponseStatusException.class, () -> bank.issue(user, UUID.randomUUID()));
    assertEquals("REPAID", bank.repay(user, loan.id()).status());
    assertEquals("REPAID", bank.repay(user, loan.id()).status());
    assertEquals(0, wallet.getKumSnapshot(user).balanceMinor());
    assertNull(bank.current(user));
    assertEquals(0L, db.queryForObject("""
      SELECT COALESCE(sum(p.delta_minor),0) FROM postings p
      JOIN journal_transactions t ON t.id=p.transaction_id WHERE t.entity_id=?
      """, Long.class, loan.id()));
    assertEquals(4, db.queryForObject("""
      SELECT count(*) FROM postings p JOIN journal_transactions t ON t.id=p.transaction_id
      WHERE t.entity_id=?
      """, Integer.class, loan.id()));
  }

  @Test
  void overdueAppearsOnBoardAndBlocksEconomicAccessUntilRepayment() {
    UUID user = player();
    emptyWallet(user);
    var loan = bank.issue(user, UUID.randomUUID());
    db.update("UPDATE bank_loans SET due_at=now()-interval '1 minute' WHERE id=?", loan.id());
    assertEquals("OVERDUE", bank.current(user).status());
    assertTrue(bank.overdue(user));
    assertThrows(ResponseStatusException.class, () -> bank.requireEconomicAccess(user));
    assertThrows(ResponseStatusException.class, () -> p2p.create(user, UUID.randomUUID(), "SELL", 1, 1, ""));
    assertThrows(ResponseStatusException.class, () -> roulette.createRound(user, UUID.randomUUID()));
    assertTrue(bank.board().stream().anyMatch(e -> e.dueAt().equals(bank.current(user).dueAt())));
    bank.repay(user, loan.id());
    assertFalse(bank.overdue(user));
    assertDoesNotThrow(() -> bank.requireEconomicAccess(user));
  }
  @Test
  void demoResetClosesOverdueDebtWithoutChangingBalance() {
    UUID user = player();
    emptyWallet(user);
    var loan = bank.issue(user, UUID.randomUUID());
    assertThrows(ResponseStatusException.class, () -> bank.resetDemo(user, loan.id()));
    db.update("UPDATE bank_loans SET due_at=now()-interval '1 minute' WHERE id=?", loan.id());
    assertTrue(bank.current(user).demoResetAvailable());
    assertEquals("RESET", bank.resetDemo(user, loan.id()).status());
    assertEquals("RESET", bank.resetDemo(user, loan.id()).status());
    assertNull(bank.current(user));
    assertFalse(bank.overdue(user));
    assertEquals(10, wallet.getKumSnapshot(user).balanceMinor());
    assertThrows(ResponseStatusException.class, () -> bank.repay(user, loan.id()));
  }

  @Test
  void httpEndpointsRequireAuthenticationAndReturnLoan() throws Exception {
    var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup(web).build();
    var account = registration.register(new RegisterRequest("http_" + UUID.randomUUID().toString().substring(0, 12),
      "password123", true));
    emptyWallet(account.userId());
    String auth = "Bearer " + account.sessionToken();
    String base = "/api/v1/bank/loans";
    var key = UUID.randomUUID().toString();
    var get = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(base + "/active");
    mvc.perform(get).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized());
    var response = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(base)
        .header("Authorization", auth).header("Idempotency-Key", key))
      .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
      .andReturn().getResponse().getContentAsString();
    var loan = new tools.jackson.databind.ObjectMapper().readTree(response);
    assertEquals("ACTIVE", loan.get("status").asText());
    String id = loan.get("id").asText();
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(base + "/active")
        .header("Authorization", auth))
      .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(base + "/" + id + "/repay")
        .header("Authorization", auth))
      .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
  }

  @Test
  void overdueParticipantCannotSettleExistingTrade() {
    UUID buyer = player(), seller = player();
    emptyWallet(buyer);
    var loan = bank.issue(buyer, UUID.randomUUID());
    var offer = p2p.create(buyer, UUID.randomUUID(), "BUY", 1, 1, "");
    var trade = p2p.take(seller, offer.id());
    assertEquals("ACTIVE", p2p.confirm(buyer, trade.id()).status());
    db.update("UPDATE bank_loans SET due_at=now()-interval '1 minute' WHERE id=?", loan.id());
    assertThrows(ResponseStatusException.class, () -> p2p.confirm(seller, trade.id()));
    assertEquals("CANCELLED", p2p.cancelTrade(seller, trade.id()).status());
  }

  @Test
  void overduePlayerCanEarnAndRepay() {
    UUID question = UUID.randomUUID();
    db.update("INSERT INTO guess_questions(id,image_object_key,answer_normalized,hint,rules_version) VALUES (?,?,?,?,?)",
      question, "test/" + question, "кот", "животное", "guess-v1");
    try {
      UUID user = player();
      emptyWallet(user);
      var loan = bank.issue(user, UUID.randomUUID());
      db.update("UPDATE bank_loans SET due_at=now()-interval '1 minute' WHERE id=?", loan.id());
      var round = guess.startRound(user);
      String answer = db.queryForObject("SELECT answer_normalized FROM guess_questions WHERE image_object_key=?",
        String.class, round.imageObjectKey());
      var result = guess.submitAnswer(user, round.roundId(), answer);
      assertTrue(result.isCorrect());
      assertNotNull(result.rewardTransactionId());
      assertEquals(11, wallet.getKumSnapshot(user).balanceMinor());
      bank.repay(user, loan.id());
      assertFalse(bank.overdue(user));
      assertTrue(bank.board().stream().noneMatch(entry -> entry.nickname().equals(
        db.queryForObject("SELECT nickname FROM users WHERE id=?", String.class, user))));
    } finally {
      db.update("UPDATE guess_questions SET is_active=false WHERE id=?", question);
    }
  }

  @Test
  void recoveryRewardsAreLimitedForOverduePlayers() {
    UUID user = player();
    emptyWallet(user);
    var loan = bank.issue(user, UUID.randomUUID());
    db.update("UPDATE bank_loans SET due_at=now()-interval '1 minute' WHERE id=?", loan.id());
    for (int n = 0; n < 10; n++) wallet.rewardGuess(user, UUID.randomUUID());
    var error = assertThrows(ResponseStatusException.class, () -> bank.requireRecoveryGuessAccess(user));
    assertEquals(429, error.getStatusCode().value());
    bank.repay(user, loan.id());
    assertDoesNotThrow(() -> bank.requireRecoveryGuessAccess(user));
  }

}
