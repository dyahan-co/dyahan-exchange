package com.dyahan.core.p2p.api;

import com.dyahan.core.p2p.P2POrder;
import com.dyahan.core.p2p.P2POrderSide;
import com.dyahan.core.p2p.P2POrderStatus;
import com.dyahan.core.p2p.P2PService;
import com.dyahan.core.p2p.P2PTrade;
import com.dyahan.core.user.api.CurrentUserResolver;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/p2p")
public class P2PController {

  private final P2PService p2pService;
  private final CurrentUserResolver currentUserResolver;

  public P2PController(
    P2PService p2pService,
    CurrentUserResolver currentUserResolver
  ) {
    this.p2pService = p2pService;
    this.currentUserResolver = currentUserResolver;
  }

  @PostMapping("/orders")
  @ResponseStatus(HttpStatus.CREATED)
  public P2POrderResponse createOrder(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @RequestHeader("Idempotency-Key") String idempotencyKey,
    @Valid @RequestBody CreateP2POrderRequest request
  ) {
    UUID ownerId = currentUserResolver.requireUserId(authorization);
    long priceMinor = toMinor(request.priceDrub());
    P2POrder order = p2pService.createOrder(
      ownerId,
      request.side(),
      request.quantityKum(),
      priceMinor,
      request.comment(),
      idempotencyKey
    );
    return orderResponse(order);
  }

  @GetMapping("/orders")
  public PageResponse<P2POrderResponse> listOrders(
    @RequestParam(required = false) P2POrderSide side,
    @RequestParam(required = false) Long minQuantityKum,
    @RequestParam(required = false) BigDecimal maxPriceDrub,
    @RequestParam(defaultValue = "0") int page,
    @RequestParam(defaultValue = "20") int size
  ) {
    Page<P2POrder> result = p2pService.listOpenOrders(
      side,
      minQuantityKum,
      maxPriceDrub == null ? null : toMinor(maxPriceDrub),
      page,
      size
    );
    return PageResponse.from(result.map(P2PController::orderResponse));
  }

  @GetMapping("/orders/mine")
  public PageResponse<P2POrderResponse> listMyOrders(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @RequestParam(defaultValue = "0") int page,
    @RequestParam(defaultValue = "20") int size
  ) {
    UUID ownerId = currentUserResolver.requireUserId(authorization);
    return PageResponse.from(
      p2pService.listMyOrders(ownerId, page, size)
        .map(P2PController::orderResponse)
    );
  }

  @GetMapping("/orders/{orderId}")
  public P2POrderResponse getOrder(@PathVariable UUID orderId) {
    return orderResponse(p2pService.getOrder(orderId));
  }

  @DeleteMapping("/orders/{orderId}")
  public P2POrderResponse cancelOrder(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @PathVariable UUID orderId
  ) {
    UUID ownerId = currentUserResolver.requireUserId(authorization);
    return orderResponse(p2pService.cancelOrder(ownerId, orderId));
  }

  @PostMapping("/orders/{orderId}/take")
  public P2PTradeResponse takeOrder(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @RequestHeader("Idempotency-Key") String idempotencyKey,
    @PathVariable UUID orderId
  ) {
    UUID takerId = currentUserResolver.requireUserId(authorization);
    return tradeResponse(
      p2pService.takeOrder(takerId, orderId, idempotencyKey)
    );
  }

  @GetMapping("/trades")
  public PageResponse<P2PTradeResponse> listMyTrades(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @RequestParam(defaultValue = "0") int page,
    @RequestParam(defaultValue = "20") int size
  ) {
    UUID userId = currentUserResolver.requireUserId(authorization);
    return PageResponse.from(
      p2pService.listMyTrades(userId, page, size)
        .map(P2PController::tradeResponse)
    );
  }

  private static P2POrderResponse orderResponse(P2POrder order) {
    return new P2POrderResponse(
      order.getId(),
      order.getOwnerId(),
      order.getOwnerNickname(),
      order.getComment(),
      order.getSide(),
      order.getQuantityKum(),
      fromMinor(order.getPriceDrubMinor()),
      fromMinor(order.getTotalDrubMinor()),
      order.getStatus(),
      order.getCreatedAt(),
      order.getExpiresAt(),
      order.getClosedAt()
    );
  }

  private static P2PTradeResponse tradeResponse(P2PTrade trade) {
    return new P2PTradeResponse(
      trade.getId(),
      trade.getOrderId(),
      trade.getSellerId(),
      trade.getBuyerId(),
      trade.getQuantityKum(),
      fromMinor(trade.getPriceDrubMinor()),
      fromMinor(trade.getTotalDrubMinor()),
      trade.getSettledAt()
    );
  }

  private static long toMinor(BigDecimal value) {
    try {
      return value.setScale(2, RoundingMode.UNNECESSARY)
        .movePointRight(2)
        .longValueExact();
    } catch (ArithmeticException exception) {
      throw new IllegalArgumentException(
        "Цена должна содержать не более двух знаков после запятой",
        exception
      );
    }
  }

  private static BigDecimal fromMinor(long value) {
    return BigDecimal.valueOf(value, 2);
  }

  public record P2POrderResponse(
    UUID orderId,
    UUID ownerId,
    String ownerNickname,
    String comment,
    P2POrderSide side,
    long quantityKum,
    BigDecimal priceDrub,
    BigDecimal totalDrub,
    P2POrderStatus status,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt,
    OffsetDateTime closedAt
  ) {
  }

  public record P2PTradeResponse(
    UUID tradeId,
    UUID orderId,
    UUID sellerId,
    UUID buyerId,
    long quantityKum,
    BigDecimal priceDrub,
    BigDecimal totalDrub,
    OffsetDateTime settledAt
  ) {
  }

  public record PageResponse<T>(
    List<T> items,
    int page,
    int size,
    long totalElements,
    int totalPages
  ) {
    static <T> PageResponse<T> from(Page<T> page) {
      return new PageResponse<>(
        page.getContent(),
        page.getNumber(),
        page.getSize(),
        page.getTotalElements(),
        page.getTotalPages()
      );
    }
  }
}
