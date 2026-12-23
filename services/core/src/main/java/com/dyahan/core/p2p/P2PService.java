package com.dyahan.core.p2p;

import com.dyahan.core.user.UserRepository;
import com.dyahan.core.user.User;
import com.dyahan.core.user.UserRestrictionService;
import com.dyahan.core.wallet.Account;
import com.dyahan.core.wallet.AccountRepository;
import com.dyahan.core.wallet.Hold;
import com.dyahan.core.wallet.HoldRepository;
import com.dyahan.core.wallet.IdempotencyConflictException;
import com.dyahan.core.wallet.JournalTransaction;
import com.dyahan.core.wallet.JournalTransactionRepository;
import com.dyahan.core.wallet.Posting;
import com.dyahan.core.wallet.PostingRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
public class P2PService {

  public static final String P2P_ORDER_HOLD = "P2P_ORDER";
  public static final long ORDER_LIFETIME_HOURS = 24;
  public static final long DRUB_MINOR_PER_UNIT = 100;
  public static final long MAX_ORDER_QUANTITY_KUM = 1_000_000;
  private static final String KUM = "KUM";
  private static final String DRUB = "DRUB";
  private static final String CREATE_ORDER = "P2P_HOLD";
  private static final String SETTLE_ORDER = "P2P_SETTLEMENT";

  private final P2POrderRepository orderRepository;
  private final P2PTradeRepository tradeRepository;
  private final AccountRepository accountRepository;
  private final HoldRepository holdRepository;
  private final JournalTransactionRepository transactionRepository;
  private final PostingRepository postingRepository;
  private final UserRepository userRepository;
  private final UserRestrictionService restrictionService;
  private final Clock clock;

  public P2PService(
    P2POrderRepository orderRepository,
    P2PTradeRepository tradeRepository,
    AccountRepository accountRepository,
    HoldRepository holdRepository,
    JournalTransactionRepository transactionRepository,
    PostingRepository postingRepository,
    UserRepository userRepository,
    UserRestrictionService restrictionService,
    Clock clock
  ) {
    this.orderRepository = orderRepository;
    this.tradeRepository = tradeRepository;
    this.accountRepository = accountRepository;
    this.holdRepository = holdRepository;
    this.transactionRepository = transactionRepository;
    this.postingRepository = postingRepository;
    this.userRepository = userRepository;
    this.restrictionService = restrictionService;
    this.clock = clock;
  }

  @Transactional
  public P2POrder createOrder(
    UUID ownerId,
    P2POrderSide side,
    long quantityKum,
    long priceDrubMinor,
    String idempotencyKey
  ) {
    return createOrder(
      ownerId,
      side,
      quantityKum,
      priceDrubMinor,
      null,
      idempotencyKey
    );
  }

  @Transactional
  public P2POrder createOrder(
    UUID ownerId,
    P2POrderSide side,
    long quantityKum,
    long priceDrubMinor,
    String comment,
    String idempotencyKey
  ) {
    Objects.requireNonNull(side, "Не указана сторона заявки");
    validateIdempotencyKey(idempotencyKey);
    String normalizedComment = comment == null ? null : comment.trim();
    if (normalizedComment != null && normalizedComment.length() > 500) {
      throw new IllegalArgumentException(
        "Комментарий заявки не должен превышать 500 символов"
      );
    }
    if (normalizedComment != null && normalizedComment.isEmpty()) {
      normalizedComment = null;
    }
    if (quantityKum <= 0
      || quantityKum > MAX_ORDER_QUANTITY_KUM
      || priceDrubMinor <= 0) {
      throw new IllegalArgumentException(
        "Количество КУМ и цена должны быть положительными"
      );
    }

    long totalDrubMinor = Math.multiplyExact(quantityKum, priceDrubMinor);
    String request = CREATE_ORDER + "|" + ownerId + "|" + side + "|"
      + quantityKum + "|" + priceDrubMinor;
    String requestHash = hash(
      normalizedComment == null ? request : request + "|" + normalizedComment
    );

    User owner = lockUser(ownerId);
    Optional<P2POrder> existing = existingOrder(
      ownerId,
      idempotencyKey,
      requestHash
    );
    if (existing.isPresent()) {
      return existing.orElseThrow();
    }
    requireActive(owner);
    ensureTradingAllowed(ownerId);

    String currency = side == P2POrderSide.SELL_KUM ? KUM : DRUB;
    long reserveAmount = side == P2POrderSide.SELL_KUM
      ? quantityKum
      : totalDrubMinor;
    Account account = lockAccount(ownerId, currency);
    account.reserve(reserveAmount);

    OffsetDateTime now = OffsetDateTime.now(clock);
    UUID orderId = UUID.randomUUID();
    UUID holdId = UUID.randomUUID();
    Hold hold = new Hold(
      holdId,
      account.getId(),
      reserveAmount,
      P2P_ORDER_HOLD,
      orderId,
      now,
      now.plus(Duration.ofHours(ORDER_LIFETIME_HOURS))
    );
    holdRepository.saveAndFlush(hold);

    P2POrder order = new P2POrder(
      orderId,
      ownerId,
      owner.getNickname(),
      normalizedComment,
      side,
      quantityKum,
      priceDrubMinor,
      holdId,
      now,
      now.plus(Duration.ofHours(ORDER_LIFETIME_HOURS))
    );
    orderRepository.saveAndFlush(order);

    createTransaction(
      ownerId,
      CREATE_ORDER,
      orderId,
      idempotencyKey,
      requestHash
    );
    accountRepository.saveAndFlush(account);
    return order;
  }

  @Transactional(readOnly = true)
  public Page<P2POrder> listOpenOrders(
    P2POrderSide side,
    Long minQuantityKum,
    Long maxPriceDrubMinor,
    int page,
    int size
  ) {
    validatePage(page, size);
    if ((minQuantityKum != null && minQuantityKum <= 0)
      || (maxPriceDrubMinor != null && maxPriceDrubMinor <= 0)) {
      throw new IllegalArgumentException(
        "Фильтры количества и цены должны быть положительными"
      );
    }

    OffsetDateTime now = OffsetDateTime.now(clock);
    PageRequest request = PageRequest.of(page, size);
    long minQuantity = minQuantityKum == null ? 1 : minQuantityKum;
    long maxPrice = maxPriceDrubMinor == null
      ? Long.MAX_VALUE
      : maxPriceDrubMinor;

    if (side == P2POrderSide.SELL_KUM) {
      return orderRepository.findOpenSellOrders(
        now, minQuantity, maxPrice, request
      );
    }
    if (side == P2POrderSide.BUY_KUM) {
      return orderRepository.findOpenBuyOrders(
        now, minQuantity, maxPrice, request
      );
    }
    return orderRepository.findOpenOrders(
      now, minQuantity, maxPrice, request
    );
  }

  @Transactional(readOnly = true)
  public P2POrder getOrder(UUID orderId) {
    return orderRepository.findById(orderId)
      .orElseThrow(() -> notFound("Заявка не найдена"));
  }

  @Transactional(readOnly = true)
  public Page<P2POrder> listMyOrders(UUID ownerId, int page, int size) {
    validatePage(page, size);
    return orderRepository.findByOwnerIdOrderByCreatedAtDesc(
      ownerId,
      PageRequest.of(page, size)
    );
  }

  @Transactional
  public P2POrder cancelOrder(UUID ownerId, UUID orderId) {
    lockUser(ownerId);
    P2POrder order = lockOrder(orderId);
    requireOwner(order, ownerId);

    if (order.getStatus() != P2POrderStatus.OPEN) {
      if (order.getStatus() == P2POrderStatus.FILLED) {
        throw conflict("Исполненную заявку нельзя отменить");
      }
      return order;
    }

    OffsetDateTime now = OffsetDateTime.now(clock);
    Account reserveAccount = lockOrderAccount(order);
    Hold hold = lockOrderHold(order);

    reserveAccount.release(hold.getAmountMinor());
    if (!now.isBefore(order.getExpiresAt())) {
      hold.release(now);
      order.expire(now);
    } else {
      hold.release(now);
      order.cancel(now);
    }

    accountRepository.saveAndFlush(reserveAccount);
    holdRepository.saveAndFlush(hold);
    return orderRepository.saveAndFlush(order);
  }

  @Transactional(noRollbackFor = P2POrderExpiredException.class)
  public P2PTrade takeOrder(
    UUID takerId,
    UUID orderId,
    String idempotencyKey
  ) {
    validateIdempotencyKey(idempotencyKey);
    User taker = lockUser(takerId);

    String requestHash = hash(SETTLE_ORDER + "|" + takerId + "|" + orderId);
    Optional<P2PTrade> existing = existingTrade(
      takerId,
      idempotencyKey,
      requestHash
    );
    if (existing.isPresent()) {
      return existing.orElseThrow();
    }

    P2POrder order = lockOrder(orderId);
    if (order.getStatus() != P2POrderStatus.OPEN) {
      throw conflict("Заявка больше недоступна");
    }

    OffsetDateTime now = OffsetDateTime.now(clock);
    if (!now.isBefore(order.getExpiresAt())) {
      expireLockedOrder(order, now);
      throw new P2POrderExpiredException();
    }

    if (order.getOwnerId().equals(takerId)) {
      throw conflict("Нельзя принять собственную заявку");
    }

    requireActive(taker);
    User maker = userRepository.findById(order.getOwnerId())
      .orElseThrow(() -> notFound("Владелец заявки не найден"));
    requireActive(maker);
    ensureTradingAllowed(takerId);
    ensureTradingAllowed(order.getOwnerId());

    UUID sellerId = order.getSide() == P2POrderSide.SELL_KUM
      ? order.getOwnerId()
      : takerId;
    UUID buyerId = order.getSide() == P2POrderSide.BUY_KUM
      ? order.getOwnerId()
      : takerId;

    AccountSet accounts = lockAccounts(sellerId, buyerId);
    Account reservedAccount = order.getSide() == P2POrderSide.SELL_KUM
      ? accounts.sellerKum()
      : accounts.buyerDrub();
    Account holdAccount = lockOrderAccount(order, accounts);
    Hold hold = lockOrderHold(order);
    long expectedHold = order.getSide() == P2POrderSide.SELL_KUM
      ? order.getQuantityKum()
      : order.getTotalDrubMinor();

    if (!hold.isActive()
      || !holdAccount.getId().equals(hold.getAccountId())
      || hold.getAmountMinor() != expectedHold
      || !reservedAccount.getId().equals(hold.getAccountId())) {
      throw new IllegalStateException("Резерв заявки не соответствует условиям");
    }

    long quantityKum = order.getQuantityKum();
    long totalDrubMinor = order.getTotalDrubMinor();

    if (order.getSide() == P2POrderSide.SELL_KUM) {
      holdAccount.capture(quantityKum);
      accounts.buyerDrub().applyDelta(Math.negateExact(totalDrubMinor));
      accounts.buyerKum().applyDelta(quantityKum);
      accounts.sellerDrub().applyDelta(totalDrubMinor);
    } else {
      holdAccount.capture(totalDrubMinor);
      accounts.sellerKum().applyDelta(Math.negateExact(quantityKum));
      accounts.sellerDrub().applyDelta(totalDrubMinor);
      accounts.buyerKum().applyDelta(quantityKum);
    }

    hold.capture(now);
    order.fill(now);

    UUID tradeId = UUID.randomUUID();
    JournalTransaction transaction = createTransaction(
      takerId,
      SETTLE_ORDER,
      tradeId,
      idempotencyKey,
      requestHash
    );

    saveTradePostings(
      transaction,
      accounts,
      quantityKum,
      totalDrubMinor
    );
    accountRepository.saveAllAndFlush(accounts.asList());
    holdRepository.saveAndFlush(hold);
    orderRepository.saveAndFlush(order);

    P2PTrade trade = new P2PTrade(
      tradeId,
      order.getId(),
      sellerId,
      buyerId,
      quantityKum,
      order.getPriceDrubMinor(),
      totalDrubMinor,
      transaction.getId(),
      now
    );
    return tradeRepository.saveAndFlush(trade);
  }

  @Transactional(readOnly = true)
  public Page<P2PTrade> listMyTrades(UUID userId, int page, int size) {
    validatePage(page, size);
    return tradeRepository.findByBuyerIdOrSellerIdOrderBySettledAtDesc(
      userId,
      userId,
      PageRequest.of(page, size)
    );
  }

  @Transactional
  public boolean expireOrderIfDue(UUID orderId) {
    return expireOrderIfDue(orderId, OffsetDateTime.now(clock));
  }

  @Transactional
  public boolean expireOrderIfDue(UUID orderId, OffsetDateTime now) {
    Optional<P2POrder> orderResult = orderRepository.findByIdForUpdate(orderId);
    if (orderResult.isEmpty()) {
      return false;
    }

    P2POrder order = orderResult.orElseThrow();
    if (order.getStatus() != P2POrderStatus.OPEN
      || now.isBefore(order.getExpiresAt())) {
      return false;
    }

    expireLockedOrder(order, now);
    return true;
  }

  private Optional<P2POrder> existingOrder(
    UUID actorId,
    String idempotencyKey,
    String requestHash
  ) {
    Optional<JournalTransaction> existing = transactionRepository
      .findByActorIdAndOperationTypeAndIdempotencyKey(
        actorId,
        CREATE_ORDER,
        idempotencyKey
      );

    if (existing.isEmpty()) {
      return Optional.empty();
    }

    JournalTransaction transaction = existing.orElseThrow();
    requireSameRequest(transaction, requestHash);
    return Optional.of(orderRepository.findById(transaction.getEntityId())
      .orElseThrow(() -> new IllegalStateException(
        "Не найдена заявка для ключа идемпотентности"
      )));
  }

  private Optional<P2PTrade> existingTrade(
    UUID actorId,
    String idempotencyKey,
    String requestHash
  ) {
    Optional<JournalTransaction> existing = transactionRepository
      .findByActorIdAndOperationTypeAndIdempotencyKey(
        actorId,
        SETTLE_ORDER,
        idempotencyKey
      );

    if (existing.isEmpty()) {
      return Optional.empty();
    }

    JournalTransaction transaction = existing.orElseThrow();
    requireSameRequest(transaction, requestHash);
    return Optional.of(tradeRepository.findById(transaction.getEntityId())
      .orElseThrow(() -> new IllegalStateException(
        "Не найдена сделка для ключа идемпотентности"
      )));
  }

  private void requireSameRequest(
    JournalTransaction transaction,
    String requestHash
  ) {
    if (!requestHash.equals(transaction.getRequestHash())) {
      throw new IdempotencyConflictException();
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

  private void saveTradePostings(
    JournalTransaction transaction,
    AccountSet accounts,
    long quantityKum,
    long totalDrubMinor
  ) {
    postingRepository.saveAll(List.of(
      new Posting(
        UUID.randomUUID(), transaction, accounts.sellerKum(), KUM, -quantityKum
      ),
      new Posting(
        UUID.randomUUID(), transaction, accounts.buyerKum(), KUM, quantityKum
      ),
      new Posting(
        UUID.randomUUID(), transaction, accounts.buyerDrub(), DRUB,
        -totalDrubMinor
      ),
      new Posting(
        UUID.randomUUID(), transaction, accounts.sellerDrub(), DRUB,
        totalDrubMinor
      )
    ));
  }

  private AccountSet lockAccounts(UUID sellerId, UUID buyerId) {
    UUID sellerKumId = findAccountId(sellerId, KUM);
    UUID sellerDrubId = findAccountId(sellerId, DRUB);
    UUID buyerKumId = findAccountId(buyerId, KUM);
    UUID buyerDrubId = findAccountId(buyerId, DRUB);
    List<Account> locked = accountRepository.findAllByIdForUpdate(
      List.of(sellerKumId, sellerDrubId, buyerKumId, buyerDrubId)
    );
    return new AccountSet(
      requireAccount(locked, sellerKumId),
      requireAccount(locked, sellerDrubId),
      requireAccount(locked, buyerKumId),
      requireAccount(locked, buyerDrubId)
    );
  }

  private UUID findAccountId(UUID ownerId, String currency) {
    return accountRepository.findByOwnerIdAndCurrency(ownerId, currency)
      .orElseThrow(() -> new IllegalStateException(
        "Не найден счёт " + currency + " пользователя"
      ))
      .getId();
  }

  private Account requireAccount(List<Account> accounts, UUID id) {
    return accounts.stream()
      .filter(account -> id.equals(account.getId()))
      .findFirst()
      .orElseThrow(() -> new IllegalStateException(
        "Не удалось заблокировать счёт " + id
      ));
  }

  private Account lockAccount(UUID ownerId, String currency) {
    return accountRepository.findUserAccountForUpdate(ownerId, currency)
      .orElseThrow(() -> new IllegalStateException(
        "Не найден счёт " + currency + " пользователя"
      ));
  }

  private Account lockOrderAccount(P2POrder order) {
    String currency = order.getSide() == P2POrderSide.SELL_KUM ? KUM : DRUB;
    return lockAccount(order.getOwnerId(), currency);
  }

  private Account lockOrderAccount(P2POrder order, AccountSet accounts) {
    return order.getSide() == P2POrderSide.SELL_KUM
      ? accounts.sellerKum().getOwnerId().equals(order.getOwnerId())
        ? accounts.sellerKum()
        : accounts.buyerKum()
      : accounts.sellerDrub().getOwnerId().equals(order.getOwnerId())
        ? accounts.sellerDrub()
        : accounts.buyerDrub();
  }

  private Hold lockOrderHold(P2POrder order) {
    Hold hold = holdRepository.findByIdForUpdate(order.getHoldId())
      .orElseThrow(() -> new IllegalStateException("Резерв заявки не найден"));
    if (!P2P_ORDER_HOLD.equals(hold.getReason())
      || !order.getId().equals(hold.getEntityId())) {
      throw new IllegalStateException("Резерв не соответствует заявке");
    }
    return hold;
  }

  private P2POrder lockOrder(UUID orderId) {
    return orderRepository.findByIdForUpdate(orderId)
      .orElseThrow(() -> notFound("Заявка не найдена"));
  }

  private void expireLockedOrder(P2POrder order, OffsetDateTime now) {
    Account account = lockOrderAccount(order);
    Hold hold = lockOrderHold(order);
    if (hold.isActive()) {
      account.release(hold.getAmountMinor());
      hold.release(now);
      accountRepository.saveAndFlush(account);
      holdRepository.saveAndFlush(hold);
    }
    order.expire(now);
    orderRepository.saveAndFlush(order);
  }

  private void requireOwner(P2POrder order, UUID ownerId) {
    if (!order.getOwnerId().equals(ownerId)) {
      throw notFound("Заявка не найдена");
    }
  }

  private User lockUser(UUID userId) {
    return userRepository.findByIdForUpdate(userId)
      .orElseThrow(() -> notFound("Пользователь не найден"));
  }

  private void requireActive(User user) {
    if (!"ACTIVE".equals(user.getStatus())) {
      throw new ResponseStatusException(
        HttpStatus.FORBIDDEN,
        "Аккаунт не может выполнять операции P2P"
      );
    }
  }

  private void ensureTradingAllowed(UUID userId) {
    restrictionService.findP2pBlockedUntil(userId).ifPresent(blockedUntil -> {
      throw new ResponseStatusException(
        HttpStatus.FORBIDDEN,
        "P2P заблокирован до " + blockedUntil
      );
    });
  }

  private static void validateIdempotencyKey(String key) {
    if (key == null || key.isBlank() || key.length() > 120) {
      throw new IllegalArgumentException(
        "Ключ идемпотентности должен содержать от 1 до 120 символов"
      );
    }
  }

  private static void validatePage(int page, int size) {
    if (page < 0 || size < 1 || size > 100) {
      throw new IllegalArgumentException(
        "Размер страницы должен быть от 1 до 100"
      );
    }
  }

  private static String hash(String value) {
    try {
      byte[] digest = MessageDigest.getInstance("SHA-256")
        .digest(value.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 недоступен", exception);
    }
  }

  private static ResponseStatusException notFound(String message) {
    return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
  }

  private static ResponseStatusException conflict(String message) {
    return new ResponseStatusException(HttpStatus.CONFLICT, message);
  }

  private record AccountSet(
    Account sellerKum,
    Account sellerDrub,
    Account buyerKum,
    Account buyerDrub
  ) {
    List<Account> asList() {
      return new ArrayList<>(List.of(sellerKum, sellerDrub, buyerKum, buyerDrub));
    }
  }
}
