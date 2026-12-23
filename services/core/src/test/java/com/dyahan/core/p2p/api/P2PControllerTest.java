package com.dyahan.core.p2p.api;

import com.dyahan.core.api.ApiExceptionHandler;
import com.dyahan.core.p2p.P2POrder;
import com.dyahan.core.p2p.P2POrderSide;
import com.dyahan.core.p2p.P2POrderStatus;
import com.dyahan.core.p2p.P2PService;
import com.dyahan.core.p2p.P2PTrade;
import com.dyahan.core.user.api.CurrentUserResolver;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class P2PControllerTest {

  @Mock
  private P2PService p2pService;

  @Mock
  private CurrentUserResolver currentUserResolver;

  private MockMvc mvc;

  @BeforeEach
  void prepare() {
    mvc = MockMvcBuilders
      .standaloneSetup(new P2PController(p2pService, currentUserResolver))
      .setControllerAdvice(new ApiExceptionHandler())
      .build();
  }

  @Test
  void convertsDrubToMinorUnitsAndReturnsOrderDetails() throws Exception {
    UUID ownerId = UUID.randomUUID();
    P2POrder order = order(ownerId, 5, 4_210, "Только обмен в игре");
    when(currentUserResolver.requireUserId("Bearer session"))
      .thenReturn(ownerId);
    when(p2pService.createOrder(
      ownerId,
      P2POrderSide.SELL_KUM,
      5,
      4_210,
      "Только обмен в игре",
      "create-1"
    )).thenReturn(order);

    mvc.perform(post("/api/v1/p2p/orders")
        .header("Authorization", "Bearer session")
        .header("Idempotency-Key", "create-1")
        .contentType("application/json")
        .content("""
          {"side":"SELL_KUM","quantityKum":5,"priceDrub":42.10,"comment":"Только обмен в игре"}
          """))
      .andExpect(status().isCreated())
      .andExpect(jsonPath("$.ownerId").value(ownerId.toString()))
      .andExpect(jsonPath("$.ownerNickname").value("market-maker"))
      .andExpect(jsonPath("$.comment").value("Только обмен в игре"))
      .andExpect(jsonPath("$.priceDrub").value(42.10))
      .andExpect(jsonPath("$.totalDrub").value(210.50))
      .andExpect(jsonPath("$.status").value("OPEN"));

    verify(p2pService).createOrder(
      ownerId,
      P2POrderSide.SELL_KUM,
      5,
      4_210,
      "Только обмен в игре",
      "create-1"
    );
  }

  @Test
  void convertsFiltersAndMapsThePagedOrderBook() throws Exception {
    UUID ownerId = UUID.randomUUID();
    when(p2pService.listOpenOrders(
      P2POrderSide.SELL_KUM, 3L, 4_210L, 0, 20
    )).thenReturn(new PageImpl<>(
      List.of(order(ownerId, 5, 4_210)),
      PageRequest.of(0, 20),
      1
    ));

    mvc.perform(get("/api/v1/p2p/orders")
        .param("side", "SELL_KUM")
        .param("minQuantityKum", "3")
        .param("maxPriceDrub", "42.10"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1))
      .andExpect(jsonPath("$.items[0].quantityKum").value(5))
      .andExpect(jsonPath("$.items[0].totalDrub").value(210.50))
      .andExpect(jsonPath("$.totalElements").value(1));

    verify(p2pService).listOpenOrders(
      P2POrderSide.SELL_KUM, 3L, 4_210L, 0, 20
    );
  }

  @Test
  void mapsOrderOwnershipCancellationAndTradeHistoryEndpoints() throws Exception {
    UUID ownerId = UUID.randomUUID();
    OffsetDateTime settledAt = OffsetDateTime.now();
    P2POrder order = order(ownerId, 2, 4_000);
    UUID orderId = order.getId();
    when(currentUserResolver.requireUserId("Bearer session"))
      .thenReturn(ownerId);
    when(p2pService.getOrder(orderId)).thenReturn(order);
    when(p2pService.cancelOrder(ownerId, orderId)).thenReturn(order);
    when(p2pService.listMyOrders(ownerId, 0, 20))
      .thenReturn(new PageImpl<>(List.of()));
    when(p2pService.listMyTrades(ownerId, 0, 20))
      .thenReturn(new PageImpl<>(List.of()));
    when(p2pService.takeOrder(ownerId, orderId, "take-1"))
      .thenReturn(new P2PTrade(
        UUID.randomUUID(),
        orderId,
        UUID.randomUUID(),
        ownerId,
        2,
        4_000,
        8_000,
        UUID.randomUUID(),
        settledAt
      ));

    mvc.perform(get("/api/v1/p2p/orders/{orderId}", orderId))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.ownerNickname").value("market-maker"));
    mvc.perform(get("/api/v1/p2p/orders/mine")
        .header("Authorization", "Bearer session"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
    mvc.perform(delete("/api/v1/p2p/orders/{orderId}", orderId)
        .header("Authorization", "Bearer session"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.orderId").value(order.getId().toString()));
    mvc.perform(post("/api/v1/p2p/orders/{orderId}/take", orderId)
        .header("Authorization", "Bearer session")
        .header("Idempotency-Key", "take-1"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.totalDrub").value(80.00));
    mvc.perform(get("/api/v1/p2p/trades")
        .header("Authorization", "Bearer session"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
  }

  @Test
  void rejectsPricesThatCannotBeRepresentedInDrubMinorUnits() throws Exception {
    mvc.perform(get("/api/v1/p2p/orders")
        .param("maxPriceDrub", "42.001"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
  }

  private P2POrder order(UUID ownerId, long quantity, long priceMinor) {
    return order(ownerId, quantity, priceMinor, null);
  }

  private P2POrder order(
    UUID ownerId,
    long quantity,
    long priceMinor,
    String comment
  ) {
    OffsetDateTime createdAt = OffsetDateTime.now();
    return new P2POrder(
      UUID.randomUUID(),
      ownerId,
      "market-maker",
      comment,
      P2POrderSide.SELL_KUM,
      quantity,
      priceMinor,
      UUID.randomUUID(),
      createdAt,
      createdAt.plusHours(24)
    );
  }
}
