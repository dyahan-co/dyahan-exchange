package com.dyahan.core.p2p;

import com.dyahan.core.user.User;
import com.dyahan.core.user.UserRepository;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class P2PServiceTest {

  private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");
  private static final OffsetDateTime NOW_OFFSET =
    OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC);

  @Mock private P2POrderRepository orderRepository;
  @Mock private P2PTradeRepository tradeRepository;
  @Mock private AccountRepository accountRepository;
  @Mock private HoldRepository holdRepository;
  @Mock private JournalTransactionRepository transactionRepository;
  @Mock private PostingRepository postingRepository;
  @Mock private UserRepository userRepository;
  @Mock private UserRestrictionService restrictionService;

  private P2PService service;

  @BeforeEach
  void prepare() {
    service = new P2PService(
      orderRepository,
      tradeRepository,
      accountRepository,
      holdRepository,
      transactionRepository,
      postingRepository,
      userRepository,
      restrictionService,
      Clock.fixed(NOW, ZoneOffset.UTC)
    );
    lenient().when(transactionRepository.findByActorIdAndOperationTypeAndIdempotencyKey(
      any(UUID.class), anyString(), anyString()
    )).thenReturn(Optional.empty());
    lenient().when(restrictionService.findP2pBlockedUntil(any(UUID.class)))
      .thenReturn(Optional.empty());
    lenient().when(holdRepository.saveAndFlush(any(Hold.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
    lenient().when(orderRepository.saveAndFlush(any(P2POrder.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
    lenient().when(transactionRepository.saveAndFlush(any(JournalTransaction.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
    lenient().when(accountRepository.saveAndFlush(any(Account.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
    lenient().when(tradeRepository.saveAndFlush(any(P2PTrade.class)))
      .thenAnswer(invocation -> invocation.getArgument(0));
  }

  @Test
  void createsSellAndBuyOrdersWithTheCorrectAssetHeld() {
    User seller = user();
    User buyer = user();
    Account sellerKum = account(seller, "KUM", 100);
    Account buyerDrub = account(buyer, "DRUB", 1_000_000);
    when(userRepository.findByIdForUpdate(seller.getId()))
      .thenReturn(Optional.of(seller));
    when(userRepository.findByIdForUpdate(buyer.getId()))
      .thenReturn(Optional.of(buyer));
    when(accountRepository.findUserAccountForUpdate(seller.getId(), "KUM"))
      .thenReturn(Optional.of(sellerKum));
    when(accountRepository.findUserAccountForUpdate(buyer.getId(), "DRUB"))
      .thenReturn(Optional.of(buyerDrub));

    P2POrder sellOrder = service.createOrder(
      seller.getId(), P2POrderSide.SELL_KUM, 5, 4_200, "sell"
    );
    P2POrder buyOrder = service.createOrder(
      buyer.getId(), P2POrderSide.BUY_KUM, 2, 4_200, "buy"
    );

    assertEquals("player", sellOrder.getOwnerNickname());
    assertEquals(NOW_OFFSET.plusHours(24), sellOrder.getExpiresAt());
    assertEquals(95, sellerKum.getAvailableMinor());
    assertEquals(8_400, buyerDrub.getHeldMinor());
    assertEquals(991_600, buyerDrub.getAvailableMinor());
    verify(holdRepository, times(2)).saveAndFlush(any(Hold.class));
  }

  @Test
  void idempotentOrderCreateReplaysMatchingRequestAndRejectsChangedRequest() {
    User owner = user();
    P2POrder existingOrder = new P2POrder(
      UUID.randomUUID(),
      owner.getId(),
      owner.getNickname(),
      P2POrderSide.SELL_KUM,
      2,
      4_200,
      UUID.randomUUID(),
      NOW_OFFSET,
      NOW_OFFSET.plusHours(24)
    );
    JournalTransaction existingTransaction = new JournalTransaction(
      UUID.randomUUID(),
      owner.getId(),
      "P2P_HOLD",
      existingOrder.getId(),
      "repeat-create",
      sha256("P2P_HOLD|" + owner.getId() + "|SELL_KUM|2|4200")
    );
    when(userRepository.findByIdForUpdate(owner.getId()))
      .thenReturn(Optional.of(owner));
    when(transactionRepository.findByActorIdAndOperationTypeAndIdempotencyKey(
      owner.getId(), "P2P_HOLD", "repeat-create"
    )).thenReturn(Optional.of(existingTransaction));
    when(orderRepository.findById(existingOrder.getId()))
      .thenReturn(Optional.of(existingOrder));

    assertSame(
      existingOrder,
      service.createOrder(
        owner.getId(), P2POrderSide.SELL_KUM, 2, 4_200, "repeat-create"
      )
    );
    assertThrows(
      IdempotencyConflictException.class,
      () -> service.createOrder(
        owner.getId(), P2POrderSide.SELL_KUM, 3, 4_200, "repeat-create"
      )
    );
    verify(accountRepository, never())
      .findUserAccountForUpdate(any(UUID.class), anyString());
  }

  @Test
  void rejectsInvalidCreateRequestsAndActiveP2pRestrictions() {
    User owner = user();

    assertThrows(
      IllegalArgumentException.class,
      () -> service.createOrder(
        owner.getId(), P2POrderSide.SELL_KUM, 0, 4_200, "invalid"
      )
    );
    assertThrows(
      IllegalArgumentException.class,
      () -> service.createOrder(
        owner.getId(), P2POrderSide.SELL_KUM, 1, 4_200, " "
      )
    );

    when(userRepository.findByIdForUpdate(owner.getId()))
      .thenReturn(Optional.of(owner));
    when(restrictionService.findP2pBlockedUntil(owner.getId()))
      .thenReturn(Optional.of(NOW_OFFSET.plusHours(1)));
    ResponseStatusException blocked = assertThrows(
      ResponseStatusException.class,
      () -> service.createOrder(
        owner.getId(), P2POrderSide.SELL_KUM, 1, 4_200, "blocked"
      )
    );
    assertEquals(HttpStatus.FORBIDDEN, blocked.getStatusCode());

    assertThrows(
      IllegalArgumentException.class,
      () -> service.listOpenOrders(null, null, null, -1, 20)
    );
    assertThrows(
      IllegalArgumentException.class,
      () -> service.listOpenOrders(null, 0L, null, 0, 20)
    );
  }

  @Test
  void routesBookFiltersAndReturnsRequestedHistories() {
    when(orderRepository.findOpenSellOrders(
      eq(NOW_OFFSET), anyLong(), anyLong(), any()
    )).thenReturn(Page.empty(PageRequest.of(0, 10)));
    when(orderRepository.findOpenBuyOrders(
      eq(NOW_OFFSET), anyLong(), anyLong(), any()
    )).thenReturn(Page.empty(PageRequest.of(0, 10)));
    when(orderRepository.findOpenOrders(
      eq(NOW_OFFSET), anyLong(), anyLong(), any()
    )).thenReturn(Page.empty(PageRequest.of(0, 10)));
    when(orderRepository.findByOwnerIdOrderByCreatedAtDesc(
      any(UUID.class), any()
    )).thenReturn(Page.empty(PageRequest.of(0, 10)));
    when(tradeRepository.findByBuyerIdOrSellerIdOrderBySettledAtDesc(
      any(UUID.class), any(UUID.class), any()
    )).thenReturn(Page.empty(PageRequest.of(0, 10)));

    service.listOpenOrders(P2POrderSide.SELL_KUM, null, null, 0, 10);
    service.listOpenOrders(P2POrderSide.BUY_KUM, 2L, 4_200L, 0, 10);
    service.listOpenOrders(null, null, null, 0, 10);
    service.listMyOrders(UUID.randomUUID(), 0, 10);
    service.listMyTrades(UUID.randomUUID(), 0, 10);

    verify(orderRepository).findOpenSellOrders(
      NOW_OFFSET, 1, Long.MAX_VALUE, PageRequest.of(0, 10)
    );
    verify(orderRepository).findOpenBuyOrders(
      NOW_OFFSET, 2, 4_200, PageRequest.of(0, 10)
    );
    verify(orderRepository).findOpenOrders(
      NOW_OFFSET, 1, Long.MAX_VALUE, PageRequest.of(0, 10)
    );
  }

  @Test
  void cancelAndExpireReleaseTheOriginalHold() {
    User owner = user();
    UUID holdId = UUID.randomUUID();
    UUID orderId = UUID.randomUUID();
    Account kum = account(owner, "KUM", 100);
    kum.reserve(3);
    Hold hold = hold(holdId, orderId, kum.getId(), 3, NOW_OFFSET);
    P2POrder order = new P2POrder(
      orderId,
      owner.getId(),
      owner.getNickname(),
      P2POrderSide.SELL_KUM,
      3,
      4_000,
      holdId,
      NOW_OFFSET,
      NOW_OFFSET.plusHours(24)
    );
    when(userRepository.findByIdForUpdate(owner.getId()))
      .thenReturn(Optional.of(owner));
    when(orderRepository.findByIdForUpdate(orderId))
      .thenReturn(Optional.of(order));
    when(accountRepository.findUserAccountForUpdate(owner.getId(), "KUM"))
      .thenReturn(Optional.of(kum));
    when(holdRepository.findByIdForUpdate(holdId)).thenReturn(Optional.of(hold));

    assertEquals(
      P2POrderStatus.CANCELLED,
      service.cancelOrder(owner.getId(), orderId).getStatus()
    );
    assertEquals(Hold.RELEASED, hold.getStatus());
    assertEquals(100, kum.getAvailableMinor());

    P2POrder expiring = new P2POrder(
      UUID.randomUUID(),
      owner.getId(),
      owner.getNickname(),
      P2POrderSide.SELL_KUM,
      2,
      4_000,
      UUID.randomUUID(),
      NOW_OFFSET.minusHours(24),
      NOW_OFFSET
    );
    Account secondKum = account(owner, "KUM", 20);
    secondKum.reserve(2);
    Hold secondHold = hold(
      expiring.getHoldId(),
      expiring.getId(),
      secondKum.getId(),
      2,
      expiring.getCreatedAt()
    );
    when(orderRepository.findByIdForUpdate(expiring.getId()))
      .thenReturn(Optional.of(expiring));
    when(accountRepository.findUserAccountForUpdate(owner.getId(), "KUM"))
      .thenReturn(Optional.of(secondKum));
    when(holdRepository.findByIdForUpdate(expiring.getHoldId()))
      .thenReturn(Optional.of(secondHold));

    assertTrue(service.expireOrderIfDue(expiring.getId(), NOW_OFFSET));
    assertEquals(P2POrderStatus.EXPIRED, expiring.getStatus());
    assertEquals(Hold.RELEASED, secondHold.getStatus());
    assertFalse(service.expireOrderIfDue(expiring.getId(), NOW_OFFSET));
    assertFalse(service.expireOrderIfDue(UUID.randomUUID(), NOW_OFFSET));
  }

  @Test
  void settlesSellOrderByMovingBothAssetsAndWritesJournalPostings() {
    User seller = user();
    User buyer = user();
    P2POrder order = new P2POrder(
      UUID.randomUUID(),
      seller.getId(),
      seller.getNickname(),
      P2POrderSide.SELL_KUM,
      5,
      4_200,
      UUID.randomUUID(),
      NOW_OFFSET.minusMinutes(1),
      NOW_OFFSET.plusHours(23)
    );
    Account sellerKum = account(seller, "KUM", 100);
    sellerKum.reserve(5);
    Account sellerDrub = account(seller, "DRUB", 1_000_000);
    Account buyerKum = account(buyer, "KUM", 100);
    Account buyerDrub = account(buyer, "DRUB", 1_000_000);
    Hold hold = hold(
      order.getHoldId(),
      order.getId(),
      sellerKum.getId(),
      5,
      order.getCreatedAt()
    );
    stubTake(buyer, seller, order, hold, sellerKum, sellerDrub, buyerKum, buyerDrub);

    P2PTrade trade = service.takeOrder(buyer.getId(), order.getId(), "take-sell");

    assertEquals(seller.getId(), trade.getSellerId());
    assertEquals(buyer.getId(), trade.getBuyerId());
    assertEquals(95, sellerKum.getBalanceMinor());
    assertEquals(1_021_000, sellerDrub.getBalanceMinor());
    assertEquals(105, buyerKum.getBalanceMinor());
    assertEquals(979_000, buyerDrub.getBalanceMinor());
    assertEquals(Hold.CAPTURED, hold.getStatus());
    verify(postingRepository).saveAll(argThat(this::hasBalancedPostings));
  }

  @Test
  void settlesBuyOrderByCapturingDrubAndCreditingTheBuyerKum() {
    User buyer = user();
    User seller = user();
    P2POrder order = new P2POrder(
      UUID.randomUUID(),
      buyer.getId(),
      buyer.getNickname(),
      P2POrderSide.BUY_KUM,
      5,
      4_200,
      UUID.randomUUID(),
      NOW_OFFSET.minusMinutes(1),
      NOW_OFFSET.plusHours(23)
    );
    Account sellerKum = account(seller, "KUM", 100);
    Account sellerDrub = account(seller, "DRUB", 1_000_000);
    Account buyerKum = account(buyer, "KUM", 100);
    Account buyerDrub = account(buyer, "DRUB", 1_000_000);
    buyerDrub.reserve(21_000);
    Hold hold = hold(
      order.getHoldId(),
      order.getId(),
      buyerDrub.getId(),
      21_000,
      order.getCreatedAt()
    );
    stubTake(seller, buyer, order, hold, sellerKum, sellerDrub, buyerKum, buyerDrub);

    P2PTrade trade = service.takeOrder(seller.getId(), order.getId(), "take-buy");

    assertEquals(seller.getId(), trade.getSellerId());
    assertEquals(buyer.getId(), trade.getBuyerId());
    assertEquals(95, sellerKum.getBalanceMinor());
    assertEquals(1_021_000, sellerDrub.getBalanceMinor());
    assertEquals(105, buyerKum.getBalanceMinor());
    assertEquals(979_000, buyerDrub.getBalanceMinor());
    assertEquals(Hold.CAPTURED, hold.getStatus());
    verify(postingRepository).saveAll(argThat(this::hasBalancedPostings));
  }

  @Test
  void rejectsSelfTakesBlockedUsersAndExpiredOrders() {
    User seller = user();
    User buyer = user();
    P2POrder selfOrder = openSellOrder(seller, 2, NOW_OFFSET.plusHours(1));
    when(userRepository.findByIdForUpdate(seller.getId()))
      .thenReturn(Optional.of(seller));
    when(orderRepository.findByIdForUpdate(selfOrder.getId()))
      .thenReturn(Optional.of(selfOrder));
    ResponseStatusException selfTake = assertThrows(
      ResponseStatusException.class,
      () -> service.takeOrder(seller.getId(), selfOrder.getId(), "self")
    );
    assertEquals(HttpStatus.CONFLICT, selfTake.getStatusCode());

    P2POrder blockedOrder = openSellOrder(seller, 2, NOW_OFFSET.plusHours(1));
    when(userRepository.findByIdForUpdate(buyer.getId()))
      .thenReturn(Optional.of(buyer));
    when(orderRepository.findByIdForUpdate(blockedOrder.getId()))
      .thenReturn(Optional.of(blockedOrder));
    when(userRepository.findById(seller.getId())).thenReturn(Optional.of(seller));
    when(restrictionService.findP2pBlockedUntil(buyer.getId()))
      .thenReturn(Optional.of(NOW_OFFSET.plusHours(1)));
    ResponseStatusException blocked = assertThrows(
      ResponseStatusException.class,
      () -> service.takeOrder(buyer.getId(), blockedOrder.getId(), "blocked")
    );
    assertEquals(HttpStatus.FORBIDDEN, blocked.getStatusCode());

    P2POrder expired = openSellOrder(seller, 2, NOW_OFFSET);
    Account expiredKum = account(seller, "KUM", 10);
    expiredKum.reserve(2);
    Hold expiredHold = hold(
      expired.getHoldId(),
      expired.getId(),
      expiredKum.getId(),
      2,
      expired.getCreatedAt()
    );
    when(orderRepository.findByIdForUpdate(expired.getId()))
      .thenReturn(Optional.of(expired));
    when(accountRepository.findUserAccountForUpdate(seller.getId(), "KUM"))
      .thenReturn(Optional.of(expiredKum));
    when(holdRepository.findByIdForUpdate(expired.getHoldId()))
      .thenReturn(Optional.of(expiredHold));
    when(userRepository.findByIdForUpdate(buyer.getId()))
      .thenReturn(Optional.of(buyer));

    assertThrows(
      P2POrderExpiredException.class,
      () -> service.takeOrder(buyer.getId(), expired.getId(), "expired")
    );
    assertEquals(P2POrderStatus.EXPIRED, expired.getStatus());
    assertEquals(10, expiredKum.getAvailableMinor());
  }

  @Test
  void returnsOrderNotFoundAndRejectsCancellingAnotherPlayersOrder() {
    User owner = user();
    User stranger = user();
    assertThrows(
      ResponseStatusException.class,
      () -> service.getOrder(UUID.randomUUID())
    );
    P2POrder order = openSellOrder(owner, 1, NOW_OFFSET.plusHours(1));
    UUID orderId = order.getId();
    when(userRepository.findByIdForUpdate(stranger.getId()))
      .thenReturn(Optional.of(stranger));
    when(orderRepository.findByIdForUpdate(orderId))
      .thenReturn(Optional.of(order));

    ResponseStatusException forbidden = assertThrows(
      ResponseStatusException.class,
      () -> service.cancelOrder(stranger.getId(), orderId)
    );
    assertEquals(HttpStatus.NOT_FOUND, forbidden.getStatusCode());
  }

  private void stubTake(
    User taker,
    User maker,
    P2POrder order,
    Hold hold,
    Account sellerKum,
    Account sellerDrub,
    Account buyerKum,
    Account buyerDrub
  ) {
    when(userRepository.findByIdForUpdate(taker.getId()))
      .thenReturn(Optional.of(taker));
    when(userRepository.findById(maker.getId())).thenReturn(Optional.of(maker));
    when(orderRepository.findByIdForUpdate(order.getId()))
      .thenReturn(Optional.of(order));
    when(holdRepository.findByIdForUpdate(hold.getId()))
      .thenReturn(Optional.of(hold));
    when(accountRepository.findByOwnerIdAndCurrency(sellerKum.getOwnerId(), "KUM"))
      .thenReturn(Optional.of(sellerKum));
    when(accountRepository.findByOwnerIdAndCurrency(sellerDrub.getOwnerId(), "DRUB"))
      .thenReturn(Optional.of(sellerDrub));
    when(accountRepository.findByOwnerIdAndCurrency(buyerKum.getOwnerId(), "KUM"))
      .thenReturn(Optional.of(buyerKum));
    when(accountRepository.findByOwnerIdAndCurrency(buyerDrub.getOwnerId(), "DRUB"))
      .thenReturn(Optional.of(buyerDrub));
    when(accountRepository.findAllByIdForUpdate(anyList()))
      .thenReturn(List.of(sellerKum, sellerDrub, buyerKum, buyerDrub));
  }

  private P2POrder openSellOrder(User owner, long quantity, OffsetDateTime expiresAt) {
    return new P2POrder(
      UUID.randomUUID(),
      owner.getId(),
      owner.getNickname(),
      P2POrderSide.SELL_KUM,
      quantity,
      4_000,
      UUID.randomUUID(),
      expiresAt.minusHours(24),
      expiresAt
    );
  }

  private User user() {
    return new User(
      UUID.randomUUID(),
      "player",
      UUID.randomUUID().toString().substring(0, 24),
      "hash",
      NOW_OFFSET
    );
  }

  private Account account(User user, String currency, long balance) {
    Account account = new Account(UUID.randomUUID(), user.getId(), currency);
    account.applyDelta(balance);
    return account;
  }

  private Hold hold(
    UUID holdId,
    UUID orderId,
    UUID accountId,
    long amount,
    OffsetDateTime createdAt
  ) {
    return new Hold(
      holdId,
      accountId,
      amount,
      P2PService.P2P_ORDER_HOLD,
      orderId,
      createdAt,
      createdAt.plusHours(24)
    );
  }

  private String sha256(String value) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
        .digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception exception) {
      throw new AssertionError(exception);
    }
  }

  private boolean hasBalancedPostings(Iterable<Posting> postings) {
    long kumDelta = 0;
    long drubDelta = 0;
    int count = 0;

    for (Posting posting : postings) {
      count++;
      if ("KUM".equals(posting.getCurrency())) {
        kumDelta += posting.getDeltaMinor();
      } else if ("DRUB".equals(posting.getCurrency())) {
        drubDelta += posting.getDeltaMinor();
      }
    }

    return count == 4 && kumDelta == 0 && drubDelta == 0;
  }
}
