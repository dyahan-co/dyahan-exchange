package com.dyahan.core.duel;

import com.dyahan.core.guess.GuessQuestion;
import com.dyahan.core.guess.GuessQuestionRepository;
import com.dyahan.core.guess.storage.GuessImageUrlService;
import com.dyahan.core.user.UserRegistrationService;
import com.dyahan.core.user.api.RegisterRequest;
import com.dyahan.core.wallet.WalletService;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = {
  "spring.datasource.url=${TEST_DB_URL:jdbc:postgresql://localhost:5433/dyahan_test}"
})
class DuelIntegrationTest {

  @Autowired
  private DuelService duelService;

  @Autowired
  private UserRegistrationService registrationService;

  @Autowired
  private WalletService walletService;

  @Autowired
  private JdbcTemplate jdbcTemplate;

  @Autowired
  private GuessQuestionRepository questionRepository;

  @MockitoBean
  private GuessImageUrlService imageUrlService;

  @MockitoBean(name = "duelClock")
  private Clock clock;

  @MockitoBean
  private DuelScheduler scheduler;

  private AtomicReference<Instant> time;
  private UUID playerA;
  private UUID playerB;
  private UUID voterA;
  private UUID voterB;
  private UUID voterC;

  @BeforeEach
  void prepare() {
    time = new AtomicReference<>(Instant.now());
    when(clock.getZone()).thenReturn(ZoneOffset.UTC);
    when(clock.instant()).thenAnswer(invocation -> time.get());
    when(imageUrlService.createPresignedGetUrl(anyString()))
      .thenAnswer(invocation -> "https://images.test/" + invocation.getArgument(0));
    questionRepository.saveAndFlush(new GuessQuestion(
      UUID.randomUUID(),
      "duel-image-" + UUID.randomUUID() + ".svg",
      "test",
      "Изображение для теста",
      "guess-v1"
    ));

    playerA = registerUser();
    playerB = registerUser();
    voterA = registerUser();
    voterB = registerUser();
    voterC = registerUser();
  }

  @Test
  void reservesBothPlayerStakesAndDoesNotMatchAPlayerTwice() {
    DuelService.DuelResponse waiting = duelService.joinQueue(playerA);
    assertEquals(Duel.WAITING, waiting.status());
    assertWallet(playerA, 100, 95, 5);

    DuelService.DuelResponse started = duelService.joinQueue(playerB);
    assertEquals(Duel.ANSWERING, started.status());
    assertEquals(waiting.duelId(), started.duelId());
    assertEquals(waiting.imageUrl(), started.imageUrl());
    assertEquals(waiting.duelId(), duelService.active(playerA).duelId());
    assertWallet(playerB, 100, 95, 5);

    DuelService.DuelResponse repeated = duelService.joinQueue(playerA);
    assertEquals(waiting.duelId(), repeated.duelId());
    assertWallet(playerA, 100, 95, 5);
  }

  @Test
  void rejectsQueueWithoutActiveImagesAndDoesNotReserveAStake() {
    jdbcTemplate.update("UPDATE guess_questions SET is_duel_active = FALSE");

    org.springframework.web.server.ResponseStatusException exception = assertThrows(
      org.springframework.web.server.ResponseStatusException.class,
      () -> duelService.joinQueue(playerA)
    );

    assertEquals(HttpStatus.SERVICE_UNAVAILABLE, exception.getStatusCode());
    assertWallet(playerA, 100, 100, 0);
  }

  @Test
  void hidesOpponentAnswerUntilBothPlayersHaveSubmitted() {
    DuelService.DuelResponse duel = startDuel();

    DuelService.DuelResponse firstAnswer = duelService.submitAnswer(
      playerA,
      duel.duelId(),
      "   Кот запускает бычий рынок на Луну   "
    );
    assertEquals(Duel.ANSWERING, firstAnswer.status());
    assertEquals("Кот запускает бычий рынок на Луну", firstAnswer.answerA());
    assertNull(firstAnswer.answerB());
    DuelService.DuelResponse spectator = duelService.get(voterA, duel.duelId());
    assertNull(spectator.answerA());
    assertNull(spectator.answerB());

    DuelService.DuelResponse voting = duelService.submitAnswer(
      playerB,
      duel.duelId(),
      "Ликвидность ушла искать кота"
    );
    assertEquals(Duel.VOTING, voting.status());
    assertEquals("Кот запускает бычий рынок на Луну", voting.answerA());
    assertEquals("Ликвидность ушла искать кота", voting.answerB());
  }

  @Test
  void winnerReceivesThePlayerPotAndWinningVotersShareLosingBets() {
    DuelService.DuelResponse duel = startDuel();
    answerBoth(duel);

    duelService.vote(voterA, duel.duelId(), Duel.SIDE_A);
    duelService.vote(voterB, duel.duelId(), Duel.SIDE_B);
    duelService.vote(voterC, duel.duelId(), Duel.SIDE_B);

    assertWallet(voterA, 100, 99, 1);
    OffsetDateTime deadline = duelService.get(voterA, duel.duelId()).deadline();
    time.set(deadline.toInstant().plusSeconds(1));
    assertTrue(duelService.settleDueDuel(duel.duelId()));

    DuelService.DuelResponse result = duelService.get(playerB, duel.duelId());
    assertEquals(Duel.SETTLED, result.status());
    assertEquals(Duel.SIDE_B, result.winnerSide());
    assertEquals(1, result.votesA());
    assertEquals(2, result.votesB());
    assertWallet(playerA, 95, 95, 0);
    assertWallet(playerB, 105, 105, 0);
    assertWallet(voterA, 99, 99, 0);
    assertEquals(201, walletService.getKumSnapshot(voterB).balanceMinor()
      + walletService.getKumSnapshot(voterC).balanceMinor());
  }

  @Test
  void tieReturnsPlayerAndSpectatorStakes() {
    DuelService.DuelResponse duel = startDuel();
    answerBoth(duel);
    duelService.vote(voterA, duel.duelId(), Duel.SIDE_A);
    duelService.vote(voterB, duel.duelId(), Duel.SIDE_B);

    OffsetDateTime deadline = duelService.get(voterA, duel.duelId()).deadline();
    time.set(deadline.toInstant().plusSeconds(1));
    duelService.settleDueDuel(duel.duelId());

    DuelService.DuelResponse result = duelService.get(voterA, duel.duelId());
    assertEquals(Duel.DRAW, result.winnerSide());
    assertWallet(playerA, 100, 100, 0);
    assertWallet(playerB, 100, 100, 0);
    assertWallet(voterA, 100, 100, 0);
    assertWallet(voterB, 100, 100, 0);
  }

  @Test
  void repeatedVoteDoesNotReserveAnotherStakeAndCannotChangeSide() {
    DuelService.DuelResponse duel = startDuel();
    answerBoth(duel);

    duelService.vote(voterA, duel.duelId(), Duel.SIDE_A);
    duelService.vote(voterA, duel.duelId(), Duel.SIDE_A);
    assertWallet(voterA, 100, 99, 1);

    assertThrows(
      org.springframework.web.server.ResponseStatusException.class,
      () -> duelService.vote(voterA, duel.duelId(), Duel.SIDE_B)
    );
    assertWallet(voterA, 100, 99, 1);
  }

  @Test
  void spectatorCannotJoinTheQueueWhileTheirVoteIsStillReserved() {
    DuelService.DuelResponse duel = startDuel();
    answerBoth(duel);
    duelService.vote(voterA, duel.duelId(), Duel.SIDE_A);

    assertThrows(
      org.springframework.web.server.ResponseStatusException.class,
      () -> duelService.joinQueue(voterA)
    );
    assertWallet(voterA, 100, 99, 1);
  }

  @Test
  void cancellingAnUnmatchedQueueEntryReleasesItsStake() {
    DuelService.DuelResponse waiting = duelService.joinQueue(playerA);
    DuelService.DuelResponse cancelled = duelService.cancelQueue(playerA);

    assertEquals(waiting.duelId(), cancelled.duelId());
    assertEquals(Duel.CANCELLED, cancelled.status());
    assertWallet(playerA, 100, 100, 0);
  }

  @Test
  void answerTimeoutWithNoResponsesRefundsBothPlayers() {
    DuelService.DuelResponse duel = startDuel();
    OffsetDateTime deadline = duel.deadline();
    time.set(deadline.toInstant().plusSeconds(1));

    assertTrue(duelService.settleDueDuel(duel.duelId()));
    assertEquals(Duel.DRAW, duelService.get(playerA, duel.duelId()).winnerSide());
    assertWallet(playerA, 100, 100, 0);
    assertWallet(playerB, 100, 100, 0);
  }

  @Test
  void answerTimeoutAwardsThePlayerWhoSubmitted() {
    DuelService.DuelResponse duel = startDuel();
    duelService.submitAnswer(playerA, duel.duelId(), "Промпт игрока A");
    OffsetDateTime deadline = duel.deadline();
    time.set(deadline.toInstant().plusSeconds(1));

    duelService.settleDueDuel(duel.duelId());

    assertEquals(Duel.SIDE_A, duelService.get(playerA, duel.duelId()).winnerSide());
    assertWallet(playerA, 105, 105, 0);
    assertWallet(playerB, 95, 95, 0);
  }

  private DuelService.DuelResponse startDuel() {
    duelService.joinQueue(playerA);
    return duelService.joinQueue(playerB);
  }

  private void answerBoth(DuelService.DuelResponse duel) {
    duelService.submitAnswer(playerA, duel.duelId(), "Промпт игрока A");
    duelService.submitAnswer(playerB, duel.duelId(), "Промпт игрока B");
  }

  private UUID registerUser() {
    String nickname = "duel_" + UUID.randomUUID().toString().replace("-", "").substring(0, 18);
    return registrationService.register(
      new RegisterRequest(nickname, "IntegrationTestPassword123", true)
    ).userId();
  }

  private void assertWallet(UUID userId, long balance, long available, long held) {
    WalletService.WalletSnapshot wallet = walletService.getKumSnapshot(userId);
    assertEquals(balance, wallet.balanceMinor());
    assertEquals(available, wallet.availableMinor());
    assertEquals(held, wallet.heldMinor());
  }
}
