package com.dyahan.core.duel;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Component
public class DuelScheduler {

  private static final Logger log = LoggerFactory.getLogger(DuelScheduler.class);
  private static final int BATCH_SIZE = 100;

  private final DuelRepository duelRepository;
  private final DuelService duelService;
  private final Clock clock;

  public DuelScheduler(
    DuelRepository duelRepository,
    DuelService duelService,
    @Qualifier("duelClock") Clock clock
  ) {
    this.duelRepository = duelRepository;
    this.duelService = duelService;
    this.clock = clock;
  }

  @Scheduled(fixedDelayString = "${duel.settlement-delay-ms:1000}")
  public void settleDueDuels() {
    List<UUID> duelIds;

    try {
      duelIds = duelRepository.findDueDuelIds(
        OffsetDateTime.now(clock),
        PageRequest.of(0, BATCH_SIZE)
      );
    } catch (RuntimeException exception) {
      log.error("Не удалось получить дуэли для завершения", exception);
      return;
    }

    for (UUID duelId : duelIds) {
      try {
        duelService.settleDueDuel(duelId);
      } catch (RuntimeException exception) {
        log.error("Не удалось завершить дуэль {}", duelId, exception);
      }
    }
  }
}
