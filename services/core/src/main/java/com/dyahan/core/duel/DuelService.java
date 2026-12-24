package com.dyahan.core.duel;

import com.dyahan.core.bank.BankService;
import com.dyahan.core.guess.GuessQuestion;
import com.dyahan.core.guess.GuessQuestionRepository;
import com.dyahan.core.guess.storage.GuessImageUrlService;
import com.dyahan.core.user.User;
import com.dyahan.core.user.UserRepository;
import com.dyahan.core.wallet.WalletService;
import com.dyahan.core.wallet.WalletService.DuelBet;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import java.util.UUID;

@Service
public class DuelService {

  public static final long PLAYER_STAKE = 5L;
  public static final long VOTE_STAKE = 1L;
  private static final long QUEUE_SECONDS = 60L;
  private static final long ANSWER_SECONDS = 60L;
  private static final long VOTE_SECONDS = 25L;
  private static final long HOLD_SECONDS = 180L;
  private static final String LEGACY_PROMPT_IMAGE = "/duel-image.svg";

  private final DuelRepository duelRepository;
  private final GuessQuestionRepository questionRepository;
  private final GuessImageUrlService imageUrlService;
  private final DuelVoteRepository voteRepository;
  private final DuelQueueLockRepository queueLockRepository;
  private final UserRepository userRepository;
  private final WalletService walletService;
  private final BankService bank;
  private final Clock clock;

  public DuelService(
    DuelRepository duelRepository,
    GuessQuestionRepository questionRepository,
    GuessImageUrlService imageUrlService,
    DuelVoteRepository voteRepository,
    DuelQueueLockRepository queueLockRepository,
    UserRepository userRepository,
    WalletService walletService,
    BankService bank,
    @Qualifier("duelClock") Clock clock
  ) {
    this.duelRepository = duelRepository;
    this.questionRepository = questionRepository;
    this.imageUrlService = imageUrlService;
    this.voteRepository = voteRepository;
    this.queueLockRepository = queueLockRepository;
    this.userRepository = userRepository;
    this.walletService = walletService;
    this.bank = bank;
    this.clock = clock;
  }

  @Transactional
  public DuelResponse joinQueue(UUID userId) {
    Objects.requireNonNull(userId);
    User user = lockUser(userId);
    requireEligible(user);
    OffsetDateTime now = now();

    if (voteRepository.countActiveVotesForUser(userId) > 0) {
      throw new ResponseStatusException(
        HttpStatus.CONFLICT,
        "Завершите активную ставку зрителя перед поиском дуэли"
      );
    }

    Duel existing = activeForUser(userId, now);
    if (existing != null) return response(existing, userId);

    queueLockRepository.lockQueue(1);
    existing = activeForUser(userId, now);
    if (existing != null) return response(existing, userId);

    List<Duel> waiting = duelRepository.findWaitingForUpdate(
      userId,
      now,
      PageRequest.of(0, 1)
    );

    if (!waiting.isEmpty()) {
      Duel duel = waiting.get(0);
      UUID holdId = UUID.randomUUID();
      walletService.reserveDuelStake(
        userId,
        duel.getId(),
        holdId,
        now,
        now.plusSeconds(HOLD_SECONDS)
      );
      duel.match(userId, holdId, now.plusSeconds(ANSWER_SECONDS));
      duelRepository.flush();
      return response(duel, userId);
    }

    UUID duelId = UUID.randomUUID();
    UUID holdId = UUID.randomUUID();
    GuessQuestion question = chooseQuestion();
    walletService.reserveDuelStake(
      userId,
      duelId,
      holdId,
      now,
      now.plusSeconds(HOLD_SECONDS)
    );

    Duel duel = new Duel(
      duelId,
      userId,
      holdId,
      question.getId(),
      LEGACY_PROMPT_IMAGE,
      now,
      now.plusSeconds(QUEUE_SECONDS)
    );

    return response(duelRepository.saveAndFlush(duel), userId);
  }

  @Transactional
  public DuelResponse cancelQueue(UUID userId) {
    Objects.requireNonNull(userId);
    lockUser(userId);
    OffsetDateTime now = now();
    Duel duel = activeForUser(userId, now);

    if (duel == null || !Duel.WAITING.equals(duel.getStatus())) {
      throw new ResponseStatusException(
        HttpStatus.CONFLICT,
        "Нет активного поиска соперника"
      );
    }

    walletService.settleDuel(
      duel.getId(),
      duel.getPlayerAId(),
      duel.getHoldAId(),
      null,
      null,
      Duel.DRAW,
      List.of(),
      now
    );
    duel.cancel(now);
    return response(duel, userId);
  }

  @Transactional
  public DuelResponse active(UUID userId) {
    Objects.requireNonNull(userId);
    requireUser(userId);
    Duel duel = activeForUser(userId, now());
    return duel == null ? null : response(duel, userId);
  }

  @Transactional
  public DuelResponse get(UUID viewerId, UUID duelId) {
    Objects.requireNonNull(viewerId);
    requireUser(viewerId);
    Duel duel = lockDuel(duelId);
    settleIfDue(duel, now());
    return response(duel, viewerId);
  }

  @Transactional(readOnly = true)
  public List<DuelSummary> openDuels() {
    return duelRepository.findOpenDuels(PageRequest.of(0, 30))
      .stream()
      .map(this::summary)
      .toList();
  }

  @Transactional
  public DuelResponse submitAnswer(UUID userId, UUID duelId, String rawAnswer) {
    Objects.requireNonNull(userId);
    lockUser(userId);
    Duel duel = lockDuel(duelId);
    OffsetDateTime now = now();
    settleIfDue(duel, now);

    String answer = rawAnswer == null ? "" : rawAnswer.strip();
    if (answer.isBlank() || answer.length() > 280) {
      throw new ResponseStatusException(
        HttpStatus.BAD_REQUEST,
        "Ответ должен содержать от 1 до 280 символов"
      );
    }

    if (!Duel.ANSWERING.equals(duel.getStatus())) {
      throw new ResponseStatusException(
        HttpStatus.CONFLICT,
        "Раунд больше не принимает ответы"
      );
    }

    try {
      duel.submitAnswer(userId, answer, now, now.plusSeconds(VOTE_SECONDS));
    } catch (IllegalArgumentException | IllegalStateException exception) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, exception.getMessage());
    }

    duelRepository.flush();
    return response(duel, userId);
  }

  @Transactional
  public DuelResponse vote(UUID userId, UUID duelId, String side) {
    Objects.requireNonNull(userId);
    lockUser(userId);
    Duel duel = lockDuel(duelId);
    OffsetDateTime now = now();
    settleIfDue(duel, now);

    if (!Duel.SIDE_A.equals(side) && !Duel.SIDE_B.equals(side)) {
      throw new ResponseStatusException(
        HttpStatus.BAD_REQUEST,
        "Выберите игрока A или B"
      );
    }

    if (!Duel.VOTING.equals(duel.getStatus())) {
      throw new ResponseStatusException(
        HttpStatus.CONFLICT,
        "Голосование сейчас недоступно"
      );
    }

    if (duel.sideFor(userId) != null) {
      throw new ResponseStatusException(
        HttpStatus.FORBIDDEN,
        "Участники дуэли не могут голосовать"
      );
    }

    Optional<DuelVote> previous = voteRepository.findByDuelIdAndUserId(duelId, userId);
    if (previous.isPresent()) {
      if (!side.equals(previous.orElseThrow().getSide())) {
        throw new ResponseStatusException(
          HttpStatus.CONFLICT,
          "Вы уже проголосовали за другого игрока"
        );
      }

      return response(duel, userId);
    }

    if (activeForUser(userId, now) != null) {
      throw new ResponseStatusException(
        HttpStatus.CONFLICT,
        "Сначала завершите свою активную дуэль"
      );
    }

    UUID voteId = UUID.randomUUID();
    walletService.reserveDuelVote(
      userId,
      voteId,
      now,
      now.plusSeconds(HOLD_SECONDS)
    );
    voteRepository.saveAndFlush(new DuelVote(
      voteId,
      duelId,
      userId,
      voteId,
      side,
      now
    ));

    return response(duel, userId);
  }

  @Transactional
  public boolean settleDueDuel(UUID duelId) {
    Duel duel = duelRepository.findByIdForUpdate(duelId).orElse(null);
    return duel != null && settleIfDue(duel, now());
  }

  private Duel activeForUser(UUID userId, OffsetDateTime now) {
    List<Duel> active = duelRepository.findActiveForUser(
      userId,
      PageRequest.of(0, 1)
    );

    if (active.isEmpty()) return null;

    Duel duel = duelRepository.findByIdForUpdate(active.get(0).getId())
      .orElseThrow(() -> new IllegalStateException("Дуэль исчезла во время запроса"));

    if (settleIfDue(duel, now)) return null;
    return duel;
  }

  private boolean settleIfDue(Duel duel, OffsetDateTime now) {
    if (!duel.isDue(now)) return false;

    if (Duel.WAITING.equals(duel.getStatus())) {
      walletService.settleDuel(
        duel.getId(),
        duel.getPlayerAId(),
        duel.getHoldAId(),
        null,
        null,
        Duel.DRAW,
        List.of(),
        now
      );
      duel.cancel(now);
      duelRepository.flush();
      return true;
    }

    List<DuelVote> votes = voteRepository.findByDuelIdOrderByCreatedAtAscIdAsc(duel.getId());
    int votesA = (int) votes.stream().filter(vote -> Duel.SIDE_A.equals(vote.getSide())).count();
    int votesB = votes.size() - votesA;
    String winnerSide;

    if (Duel.ANSWERING.equals(duel.getStatus())) {
      if (duel.getAnswerA() == null && duel.getAnswerB() == null) {
        winnerSide = Duel.DRAW;
      } else {
        winnerSide = duel.getAnswerA() == null ? Duel.SIDE_B : Duel.SIDE_A;
      }
    } else {
      winnerSide = votesA == votesB
        ? Duel.DRAW
        : votesA > votesB ? Duel.SIDE_A : Duel.SIDE_B;
    }

    List<DuelBet> bets = votes.stream()
      .map(vote -> new DuelBet(
        vote.getUserId(),
        vote.getId(),
        vote.getHoldId(),
        vote.getSide()
      ))
      .toList();

    UUID transactionId = walletService.settleDuel(
      duel.getId(),
      duel.getPlayerAId(),
      duel.getHoldAId(),
      duel.getPlayerBId(),
      duel.getHoldBId(),
      winnerSide,
      bets,
      now
    );
    duel.settle(winnerSide, votesA, votesB, transactionId, now);
    duelRepository.flush();
    return true;
  }

  private DuelResponse response(Duel duel, UUID viewerId) {
    requireUser(viewerId);
    User playerA = requireUser(duel.getPlayerAId());
    User playerB = duel.getPlayerBId() == null
      ? null
      : requireUser(duel.getPlayerBId());
    boolean revealAnswers = Duel.VOTING.equals(duel.getStatus())
      || Duel.SETTLED.equals(duel.getStatus());
    String viewerSide = duel.sideFor(viewerId);
    Optional<DuelVote> vote = voteRepository.findByDuelIdAndUserId(duel.getId(), viewerId);
    int votesA = Duel.SETTLED.equals(duel.getStatus())
      ? duel.getVotesA()
      : voteRepository.countByDuelIdAndSide(duel.getId(), Duel.SIDE_A);
    int votesB = Duel.SETTLED.equals(duel.getStatus())
      ? duel.getVotesB()
      : voteRepository.countByDuelIdAndSide(duel.getId(), Duel.SIDE_B);
    OffsetDateTime deadline = Duel.VOTING.equals(duel.getStatus())
      ? duel.getVotingDeadline()
      : duel.getAnswerDeadline();

    return new DuelResponse(
      duel.getId(),
      duel.getStatus(),
      viewerSide,
      duel.getQuestionId() == null
        ? duel.getImageUrl()
        : imageUrlService.createPresignedGetUrl(
          questionRepository.findById(duel.getQuestionId())
            .orElseThrow(() -> new IllegalStateException("Картинка дуэли не найдена"))
            .getImageObjectKey()
        ),
      playerA.getNickname(),
      playerB == null ? null : playerB.getNickname(),
      revealAnswers || Duel.SIDE_A.equals(viewerSide) ? duel.getAnswerA() : null,
      revealAnswers || Duel.SIDE_B.equals(viewerSide) ? duel.getAnswerB() : null,
      votesA,
      votesB,
      vote.map(DuelVote::getSide).orElse(null),
      deadline,
      duel.getWinnerSide(),
      duel.getCreatedAt(),
      duel.getSettledAt()
    );
  }

  private DuelSummary summary(Duel duel) {
    User playerA = requireUser(duel.getPlayerAId());
    User playerB = requireUser(duel.getPlayerBId());
    int votesA = Duel.SETTLED.equals(duel.getStatus())
      ? duel.getVotesA()
      : voteRepository.countByDuelIdAndSide(duel.getId(), Duel.SIDE_A);
    int votesB = Duel.SETTLED.equals(duel.getStatus())
      ? duel.getVotesB()
      : voteRepository.countByDuelIdAndSide(duel.getId(), Duel.SIDE_B);

    return new DuelSummary(
      duel.getId(),
      duel.getStatus(),
      playerA.getNickname(),
      playerB.getNickname(),
      votesA + votesB,
      duel.getCreatedAt()
    );
  }

  private Duel lockDuel(UUID duelId) {
    return duelRepository.findByIdForUpdate(duelId)
      .orElseThrow(() -> new ResponseStatusException(
        HttpStatus.NOT_FOUND,
        "Дуэль не найдена"
      ));
  }

  private GuessQuestion chooseQuestion() {
    List<GuessQuestion> activeQuestions = questionRepository.findAllByDuelActiveTrue();
    if (activeQuestions.isEmpty()) {
      throw new ResponseStatusException(
        HttpStatus.SERVICE_UNAVAILABLE,
        "Нет доступных изображений для дуэли"
      );
    }

    return activeQuestions.get(ThreadLocalRandom.current().nextInt(activeQuestions.size()));
  }

  private User lockUser(UUID userId) {
    return userRepository.findByIdForUpdate(userId)
      .orElseThrow(() -> new ResponseStatusException(
        HttpStatus.NOT_FOUND,
        "Пользователь не найден"
      ));
  }

  private User requireUser(UUID userId) {
    return userRepository.findById(userId)
      .orElseThrow(() -> new ResponseStatusException(
        HttpStatus.NOT_FOUND,
        "Пользователь не найден"
      ));
  }

  private void requireEligible(User user) {
    if (!"ACTIVE".equals(user.getStatus())) {
      throw new ResponseStatusException(
        HttpStatus.FORBIDDEN,
        "Аккаунт не может начинать новые игры"
      );
    }
    bank.requireEconomicAccess(user.getId());
  }

  private OffsetDateTime now() {
    return OffsetDateTime.now(clock).truncatedTo(ChronoUnit.MICROS);
  }

  public record DuelResponse(
    UUID duelId,
    String status,
    String yourSide,
    String imageUrl,
    String playerANickname,
    String playerBNickname,
    String answerA,
    String answerB,
    int votesA,
    int votesB,
    String yourVote,
    OffsetDateTime deadline,
    String winnerSide,
    OffsetDateTime createdAt,
    OffsetDateTime settledAt
  ) {
  }

  public record DuelSummary(
    UUID duelId,
    String status,
    String playerANickname,
    String playerBNickname,
    int spectatorCount,
    OffsetDateTime createdAt
  ) {
  }
}
