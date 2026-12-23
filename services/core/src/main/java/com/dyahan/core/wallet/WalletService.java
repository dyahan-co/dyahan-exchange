package com.dyahan.core.wallet;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
public class WalletService {

  private static final String KUM = "KUM";
  private static final String DRUB = "DRUB";
  private static final String SYSTEM = "SYSTEM";
  private static final String USER = "USER";
  private static final String ISSUANCE_ACCOUNT = "KUM_ISSUANCE";
  private static final String ROULETTE_HOUSE = "ROULETTE_HOUSE";
  private static final String REGISTRATION_BONUS = "REGISTRATION_BONUS";
  private static final String GUESS_REWARD = "GUESS_REWARD";

  private static final long INITIAL_KUM = 100L;
  private static final long ROULETTE_STAKE = 2L;
  private static final long GUESS_REWARD_KUM = 1L;
  private static final long DUEL_STAKE = 5L;
  private static final long DUEL_VOTE_STAKE = 1L;

  private final AccountRepository accountRepository;
  private final JournalTransactionRepository transactionRepository;
  private final PostingRepository postingRepository;
  private final HoldRepository holdRepository;

  public WalletService(
    AccountRepository accountRepository,
    JournalTransactionRepository transactionRepository,
    PostingRepository postingRepository,
    HoldRepository holdRepository
  ) {
    this.accountRepository = accountRepository;
    this.transactionRepository = transactionRepository;
    this.postingRepository = postingRepository;
    this.holdRepository = holdRepository;
  }

  @Transactional
  public void openAccountsForNewUser(UUID userId) {
    Objects.requireNonNull(userId, "Не указан пользователь");

    if (accountRepository.findByOwnerIdAndCurrency(userId, KUM).isPresent()
      || accountRepository.findByOwnerIdAndCurrency(userId, DRUB).isPresent()) {
      throw new IllegalStateException("Счета пользователя уже созданы");
    }

    Account issuanceReference = requireSystemAccount(ISSUANCE_ACCOUNT);
    Account issuance = findLockedAccount(
      accountRepository.findAllByIdForUpdate(
        List.of(issuanceReference.getId())
      ),
      issuanceReference.getId()
    );

    Account kum = new Account(UUID.randomUUID(), userId, KUM);
    Account drub = new Account(UUID.randomUUID(), userId, DRUB);

    kum.applyDelta(INITIAL_KUM);
    issuance.applyDelta(-INITIAL_KUM);
    accountRepository.saveAllAndFlush(List.of(kum, drub));

    JournalTransaction transaction = createTransaction(
      userId,
      REGISTRATION_BONUS,
      userId,
      "registration:" + userId,
      sha256(REGISTRATION_BONUS + "|" + userId + "|" + KUM + "|" + INITIAL_KUM)
    );

    savePostings(transaction, kum, issuance, INITIAL_KUM);

    Account rubIssuance = accountRepository.findSystemAccountForUpdate(SYSTEM, "DRUB_ISSUANCE", DRUB)
      .orElseThrow(() -> new IllegalStateException("Не найден счёт выдачи демо-рублей"));
    drub.applyDelta(1200);
    accountRepository.save(drub);
    rubIssuance.applyDelta(-1200);
    JournalTransaction rubBonus = createTransaction(userId, "DEMO_RUB_BONUS", userId,
      "demo-rub:" + userId, sha256("demo-rub:" + userId));
    savePostings(rubBonus, drub, rubIssuance, 1200, DRUB);
  }

  @Transactional
  public UUID rewardGuess(UUID userId, UUID roundId) {
    if (userId == null || roundId == null) {
      throw new IllegalArgumentException("Для награды нужны userId и roundId");
    }

    Account issuanceReference = requireSystemAccount(ISSUANCE_ACCOUNT);
    Account playerReference = accountRepository
      .findByOwnerIdAndCurrency(userId, KUM)
      .orElseThrow(() -> new IllegalStateException(
        "Не найден KUM-счёт пользователя"
      ));

    List<Account> accounts = accountRepository.findAllByIdForUpdate(
      List.of(playerReference.getId(), issuanceReference.getId())
    );

    Account player = findLockedAccount(accounts, playerReference.getId());
    Account issuance = findLockedAccount(accounts, issuanceReference.getId());
    requirePlayerAccount(player, userId);

    String key = "guess-round:" + roundId;
    String hash = sha256(
      GUESS_REWARD + "|" + userId + "|" + roundId
        + "|" + KUM + "|" + GUESS_REWARD_KUM
    );

    Optional<JournalTransaction> existing = transactionRepository
      .findByActorIdAndOperationTypeAndIdempotencyKey(
        userId, GUESS_REWARD, key
      );

    if (existing.isPresent()) {
      JournalTransaction transaction = existing.orElseThrow();

      if (!hash.equals(transaction.getRequestHash())) {
        throw new IdempotencyConflictException();
      }

      return transaction.getId();
    }

    player.applyDelta(GUESS_REWARD_KUM);
    issuance.applyDelta(-GUESS_REWARD_KUM);
    accountRepository.saveAllAndFlush(List.of(player, issuance));

    JournalTransaction transaction = createTransaction(
      userId, GUESS_REWARD, roundId, key, hash
    );

    savePostings(transaction, player, issuance, GUESS_REWARD_KUM);
    return transaction.getId();
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public Hold reserveRouletteStake(
    UUID userId,
    UUID roundId,
    UUID holdId,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
  ) {
    Objects.requireNonNull(userId);
    Objects.requireNonNull(roundId);
    Objects.requireNonNull(holdId);
    Objects.requireNonNull(createdAt);
    Objects.requireNonNull(expiresAt);

    Account account = accountRepository
      .findUserAccountForUpdate(userId, KUM)
      .orElseThrow(() -> new IllegalStateException(
        "Кошелёк пользователя не найден"
      ));

    if (holdRepository.findByAccountIdAndReasonAndEntityId(
      account.getId(), Hold.ROULETTE_STAKE, roundId
    ).isPresent()) {
      throw new IllegalStateException("Резерв для этого раунда уже существует");
    }

    account.reserve(ROULETTE_STAKE);

    return holdRepository.saveAndFlush(new Hold(
      holdId,
      account.getId(),
      ROULETTE_STAKE,
      Hold.ROULETTE_STAKE,
      roundId,
      createdAt,
      expiresAt
    ));
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public Hold reserveDuelStake(
    UUID userId,
    UUID duelId,
    UUID holdId,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
  ) {
    Account account = accountRepository
      .findUserAccountForUpdate(userId, KUM)
      .orElseThrow(() -> new IllegalStateException(
        "Кошелёк пользователя не найден"
      ));

    account.reserve(DUEL_STAKE);

    return holdRepository.saveAndFlush(new Hold(
      holdId,
      account.getId(),
      DUEL_STAKE,
      Hold.DUEL_STAKE,
      duelId,
      createdAt,
      expiresAt
    ));
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public Hold reserveDuelVote(
    UUID userId,
    UUID voteId,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
  ) {
    Account account = accountRepository
      .findUserAccountForUpdate(userId, KUM)
      .orElseThrow(() -> new IllegalStateException(
        "Кошелёк пользователя не найден"
      ));

    account.reserve(DUEL_VOTE_STAKE);

    return holdRepository.saveAndFlush(new Hold(
      voteId,
      account.getId(),
      DUEL_VOTE_STAKE,
      Hold.DUEL_VOTE_STAKE,
      voteId,
      createdAt,
      expiresAt
    ));
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public UUID settleDuel(
      UUID duelId,
      UUID playerAId,
      UUID holdAId,
      UUID playerBId,
      UUID holdBId,
      String winnerSide,
      List<DuelBet> bets,
      OffsetDateTime now
    ) {
      Objects.requireNonNull(duelId);
      Objects.requireNonNull(playerAId);
      Objects.requireNonNull(holdAId);
      Objects.requireNonNull(now);
      Objects.requireNonNull(bets);

      Account referenceA = userKumAccount(playerAId);
      Account referenceB = playerBId == null ? null : userKumAccount(playerBId);
      List<UUID> accountIds = new java.util.ArrayList<>();
      accountIds.add(referenceA.getId());
      if (referenceB != null) accountIds.add(referenceB.getId());

      Map<UUID, Account> references = new java.util.HashMap<>();
      references.put(playerAId, referenceA);
      if (referenceB != null) references.put(playerBId, referenceB);

      for (DuelBet bet : bets) {
        Account reference = userKumAccount(bet.userId());
        references.put(bet.userId(), reference);
        accountIds.add(reference.getId());
      }

      List<Account> lockedAccounts = accountRepository.findAllByIdForUpdate(
        accountIds.stream().distinct().sorted().toList()
      );
      Map<UUID, Account> accounts = new java.util.HashMap<>();
      for (Account account : lockedAccounts) {
        accounts.put(account.getId(), account);
      }

      Account playerA = findLockedAccount(lockedAccounts, referenceA.getId());
      Account playerB = referenceB == null
        ? null
        : findLockedAccount(lockedAccounts, referenceB.getId());

      List<UUID> holdIds = new java.util.ArrayList<>();
      holdIds.add(holdAId);
      if (holdBId != null) holdIds.add(holdBId);
      bets.stream().map(DuelBet::holdId).forEach(holdIds::add);

      List<Hold> lockedHolds = holdRepository.findAllByIdForUpdate(
        holdIds.stream().distinct().sorted().toList()
      );
      Map<UUID, Hold> holds = new java.util.HashMap<>();
      for (Hold hold : lockedHolds) {
        holds.put(hold.getId(), hold);
      }

      Hold holdA = requireDuelHold(holds, holdAId, playerA.getId(), Hold.DUEL_STAKE, duelId, DUEL_STAKE);
      Hold holdB = playerB == null
        ? null
        : requireDuelHold(holds, holdBId, playerB.getId(), Hold.DUEL_STAKE, duelId, DUEL_STAKE);
      Map<UUID, Long> deltas = new java.util.TreeMap<>();

      if ("DRAW".equals(winnerSide)) {
        playerA.release(DUEL_STAKE);
        holdA.release(now);
        if (playerB != null && holdB != null) {
          playerB.release(DUEL_STAKE);
          holdB.release(now);
        }

        for (DuelBet bet : bets) {
          Hold voteHold = requireDuelHold(
            holds,
            bet.holdId(),
            references.get(bet.userId()).getId(),
            Hold.DUEL_VOTE_STAKE,
            bet.voteId(),
            DUEL_VOTE_STAKE
          );
          accounts.get(references.get(bet.userId()).getId()).release(DUEL_VOTE_STAKE);
          voteHold.release(now);
        }

        return null;
      }

      if (playerB == null || holdB == null) {
        throw new IllegalStateException("Нельзя рассчитать дуэль без двух участников");
      }

      boolean aWon = "A".equals(winnerSide);
      if (!aWon && !"B".equals(winnerSide)) {
        throw new IllegalArgumentException("Неизвестный победитель дуэли");
      }

      Account winner = aWon ? playerA : playerB;
      Account loser = aWon ? playerB : playerA;
      Hold winnerHold = aWon ? holdA : holdB;
      Hold loserHold = aWon ? holdB : holdA;

      winner.release(DUEL_STAKE);
      winnerHold.release(now);
      winner.applyDelta(DUEL_STAKE);
      deltas.merge(winner.getId(), DUEL_STAKE, Math::addExact);

      loser.capture(DUEL_STAKE);
      loserHold.capture(now);
      deltas.merge(loser.getId(), -DUEL_STAKE, Math::addExact);

      long losingVotePool = bets.stream()
        .filter(bet -> !winnerSide.equals(bet.side()))
        .count();
      long winningVoteCount = bets.stream()
        .filter(bet -> winnerSide.equals(bet.side()))
        .count();
      long basePayout = winningVoteCount == 0 ? 0 : losingVotePool / winningVoteCount;
      long remainder = winningVoteCount == 0 ? 0 : losingVotePool % winningVoteCount;
      long winningVotesProcessed = 0;

      for (DuelBet bet : bets) {
        Account account = accounts.get(references.get(bet.userId()).getId());
        Hold voteHold = requireDuelHold(
          holds,
          bet.holdId(),
          account.getId(),
          Hold.DUEL_VOTE_STAKE,
          bet.voteId(),
          DUEL_VOTE_STAKE
        );

        if (winnerSide.equals(bet.side())) {
          account.release(DUEL_VOTE_STAKE);
          voteHold.release(now);

          long payout = basePayout + (winningVotesProcessed < remainder ? 1 : 0);
          winningVotesProcessed++;
          if (payout > 0) {
            account.applyDelta(payout);
            deltas.merge(account.getId(), payout, Math::addExact);
          }
        } else {
          account.capture(DUEL_VOTE_STAKE);
          voteHold.capture(now);
          deltas.merge(account.getId(), -DUEL_VOTE_STAKE, Math::addExact);
        }
      }

      long net = deltas.values().stream().mapToLong(Long::longValue).sum();
      if (net != 0) {
        throw new IllegalStateException("Расчёт дуэли не сбалансирован");
      }

      JournalTransaction transaction = createTransaction(
        null,
        "DUEL_SETTLEMENT",
        duelId,
        "duel:settle:" + duelId,
        sha256("DUEL_SETTLEMENT|" + duelId + "|" + winnerSide)
      );

      List<Posting> postings = deltas.entrySet().stream()
        .filter(entry -> entry.getValue() != 0)
        .map(entry -> new Posting(
          UUID.randomUUID(),
          transaction,
          accounts.get(entry.getKey()),
          KUM,
          entry.getValue()
        ))
        .toList();
      postingRepository.saveAll(postings);

      return transaction.getId();
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public RouletteSettlement settleRoulette(
    UUID userId,
    UUID roundId,
    UUID accountId,
    UUID holdId,
    int result,
    OffsetDateTime now
  ) {
    Objects.requireNonNull(userId);
    Objects.requireNonNull(roundId);
    Objects.requireNonNull(accountId);
    Objects.requireNonNull(holdId);
    Objects.requireNonNull(now);

    if (result < 1 || result > 10) {
      throw new IllegalArgumentException("Результат рулетки должен быть от 1 до 10");
    }

    Account houseReference = requireSystemAccount(ROULETTE_HOUSE);
    List<Account> accounts = accountRepository.findAllByIdForUpdate(
      List.of(accountId, houseReference.getId())
    );

    Account player = findLockedAccount(accounts, accountId);
    Account house = findLockedAccount(accounts, houseReference.getId());
    requirePlayerAccount(player, userId);

    Hold hold = holdRepository.findByIdForUpdate(holdId)
      .orElseThrow(() -> new IllegalStateException(
        "Резерв ставки не найден"
      ));

    requireRouletteHold(hold, player.getId(), roundId);

    long balanceBefore = player.getBalanceMinor();
    long delta;
    String operationType;

    if (result == 7) {
      player.release(hold.getAmountMinor());
      hold.release(now);

      long penalty = Math.min(100L, player.getAvailableMinor());

      if (penalty <= 0) {
        throw new IllegalStateException(
          "Нарушено обеспечение резерва рулетки"
        );
      }

      delta = -penalty;
      operationType = "ROULETTE_GREEN";
      player.applyDelta(delta);
    } else if (result <= 5) {
      player.release(hold.getAmountMinor());
      hold.release(now);

      delta = ROULETTE_STAKE;
      operationType = "ROULETTE_WIN";
      player.applyDelta(delta);
    } else {
      delta = -ROULETTE_STAKE;
      operationType = "ROULETTE_LOSS";

      player.capture(hold.getAmountMinor());
      hold.capture(now);
    }

    house.applyDelta(Math.negateExact(delta));

    JournalTransaction transaction = createTransaction(
      userId,
      operationType,
      roundId,
      "roulette:settle:" + roundId,
      sha256(
        "ROULETTE_SETTLEMENT|" + userId + "|" + roundId
          + "|" + result + "|rules:1"
      )
    );

    savePostings(transaction, player, house, delta);

    return new RouletteSettlement(
      transaction.getId(),
      balanceBefore,
      player.getBalanceMinor(),
      delta,
      player.getAvailableMinor(),
      player.getHeldMinor()
    );
  }

  @Transactional(readOnly = true)
  public WalletSnapshot getKumSnapshot(UUID userId) {
    return getSnapshot(userId, KUM);
  }

  @Transactional(readOnly = true)
  public WalletSnapshot getSnapshot(UUID userId, String currency) {
    Objects.requireNonNull(userId);

    Account account = accountRepository
      .findByOwnerIdAndCurrency(userId, currency)
      .orElseThrow(() -> new IllegalStateException(
        "Кошелёк пользователя не найден"
      ));

    return new WalletSnapshot(
      account.getBalanceMinor(),
      account.getAvailableMinor(),
      account.getHeldMinor()
    );
  }

  private Account requireSystemAccount(String systemCode) {
    return accountRepository.findByAccountTypeAndSystemCodeAndCurrency(
      SYSTEM, systemCode, KUM
    ).orElseThrow(() -> new IllegalStateException(
      "Не найден системный счёт " + systemCode
    ));
  }

  private Account userKumAccount(UUID userId) {
    Account account = accountRepository
      .findByOwnerIdAndCurrency(userId, KUM)
      .orElseThrow(() -> new IllegalStateException(
        "Кошелёк пользователя не найден"
      ));
    requirePlayerAccount(account, userId);
    return account;
  }

  private Hold requireDuelHold(
    Map<UUID, Hold> holds,
    UUID holdId,
    UUID accountId,
    String reason,
    UUID entityId,
    long amount
  ) {
    Hold hold = holds.get(holdId);

    if (hold == null
      || !hold.isActive()
      || !accountId.equals(hold.getAccountId())
      || !reason.equals(hold.getReason())
      || !entityId.equals(hold.getEntityId())
      || hold.getAmountMinor() != amount) {
      throw new IllegalStateException("Резерв дуэли не соответствует операции");
    }

    return hold;
  }

  private Account findLockedAccount(List<Account> accounts, UUID id) {
    return accounts.stream()
      .filter(account -> id.equals(account.getId()))
      .findFirst()
      .orElseThrow(() -> new IllegalStateException(
        "Счёт не найден: " + id
      ));
  }

  private void requirePlayerAccount(Account account, UUID userId) {
    if (!USER.equals(account.getAccountType())
      || !userId.equals(account.getOwnerId())
      || !KUM.equals(account.getCurrency())) {
      throw new IllegalStateException(
        "Счёт не принадлежит игроку или имеет другую валюту"
      );
    }
  }

  private void requireRouletteHold(Hold hold, UUID accountId, UUID roundId) {
    if (!hold.isActive()) {
      throw new IllegalStateException("Резерв ставки уже закрыт");
    }

    if (!accountId.equals(hold.getAccountId())
      || !roundId.equals(hold.getEntityId())
      || !Hold.ROULETTE_STAKE.equals(hold.getReason())
      || hold.getAmountMinor() != ROULETTE_STAKE) {
      throw new IllegalStateException(
        "Резерв не соответствует ставке этого раунда"
      );
    }
  }

  private JournalTransaction createTransaction(
    UUID actorId,
    String operationType,
    UUID entityId,
    String idempotencyKey,
    String requestHash
  ) {
    return transactionRepository.saveAndFlush(new JournalTransaction(
      UUID.randomUUID(),
      actorId,
      operationType,
      entityId,
      idempotencyKey,
      requestHash
    ));
  }

  private void savePostings(
    JournalTransaction transaction,
    Account player,
    Account system,
    long playerDelta
  ) {
    savePostings(transaction, player, system, playerDelta, KUM);
  }

  private void savePostings(JournalTransaction transaction, Account player, Account system,
      long playerDelta, String currency) {
    if (playerDelta == 0) {
      throw new IllegalArgumentException("Нельзя создать нулевые проводки");
    }

    postingRepository.saveAll(List.of(
      new Posting(
        UUID.randomUUID(), transaction, player, currency, playerDelta
      ),
      new Posting(
        UUID.randomUUID(), transaction, system, currency,
        Math.negateExact(playerDelta)
      )
    ));
  }

  private static String sha256(String value) {
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256")
        .digest(value.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 недоступен", exception);
    }
  }

  public record WalletSnapshot(
    long balanceMinor,
    long availableMinor,
    long heldMinor
  ) {
  }

  public record RouletteSettlement(
    UUID transactionId,
    long balanceBeforeMinor,
    long balanceAfterMinor,
    long deltaMinor,
    long availableMinor,
    long heldMinor
  ) {
  }

  public record DuelBet(UUID userId, UUID voteId, UUID holdId, String side) {
  }
}
