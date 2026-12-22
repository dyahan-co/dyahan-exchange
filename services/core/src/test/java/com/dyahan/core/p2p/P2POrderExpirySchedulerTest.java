package com.dyahan.core.p2p;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.data.domain.PageRequest;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class P2POrderExpirySchedulerTest {

  @Mock private P2POrderRepository orderRepository;
  @Mock private P2PService p2pService;

  private P2POrderExpiryScheduler scheduler;

  @BeforeEach
  void prepare() {
    scheduler = new P2POrderExpiryScheduler(
      orderRepository,
      p2pService,
      Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC)
    );
  }

  @Test
  void expiresEveryOrderReturnedInTheBoundedDueBatch() {
    UUID first = UUID.randomUUID();
    UUID second = UUID.randomUUID();
    when(orderRepository.findDueOrderIds(
      any(OffsetDateTime.class),
      eq(PageRequest.of(0, 100))
    )).thenReturn(List.of(first, second));

    scheduler.expireDueOrders();

    verify(p2pService).expireOrderIfDue(first);
    verify(p2pService).expireOrderIfDue(second);
  }

  @Test
  void logsAndContinuesWhenExpiryLookupOrOneOrderFails() {
    UUID first = UUID.randomUUID();
    UUID second = UUID.randomUUID();
    when(orderRepository.findDueOrderIds(
      any(OffsetDateTime.class),
      any(PageRequest.class)
    )).thenReturn(List.of(first, second));
    doThrow(new IllegalStateException("temporary database failure"))
      .when(p2pService).expireOrderIfDue(first);

    scheduler.expireDueOrders();

    verify(p2pService).expireOrderIfDue(second);

    when(orderRepository.findDueOrderIds(
      any(OffsetDateTime.class),
      any(PageRequest.class)
    )).thenThrow(new IllegalStateException("lookup failed"));
    scheduler.expireDueOrders();
    verify(p2pService, times(1)).expireOrderIfDue(second);
  }
}
