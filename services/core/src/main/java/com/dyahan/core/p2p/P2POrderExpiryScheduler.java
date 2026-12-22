package com.dyahan.core.p2p;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Component
public class P2POrderExpiryScheduler {

  private static final Logger log =
    LoggerFactory.getLogger(P2POrderExpiryScheduler.class);
  private static final int BATCH_SIZE = 100;

  private final P2POrderRepository orderRepository;
  private final P2PService p2pService;
  private final Clock clock;

  public P2POrderExpiryScheduler(
    P2POrderRepository orderRepository,
    P2PService p2pService,
    Clock clock
  ) {
    this.orderRepository = orderRepository;
    this.p2pService = p2pService;
    this.clock = clock;
  }

  @Scheduled(fixedDelayString = "${p2p.expiration-delay-ms:1000}")
  public void expireDueOrders() {
    List<UUID> orderIds;
    try {
      orderIds = orderRepository.findDueOrderIds(
        OffsetDateTime.now(clock),
        PageRequest.of(0, BATCH_SIZE)
      );
    } catch (RuntimeException exception) {
      log.error("Не удалось получить истёкшие P2P-заявки", exception);
      return;
    }

    for (UUID orderId : orderIds) {
      try {
        p2pService.expireOrderIfDue(orderId);
      } catch (RuntimeException exception) {
        log.error("Не удалось освободить резерв заявки {}", orderId, exception);
      }
    }
  }
}
