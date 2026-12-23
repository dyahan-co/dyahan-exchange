package com.dyahan.core.duel;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DuelQueueLockRepository extends JpaRepository<DuelQueueLock, Integer> {

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select l from DuelQueueLock l where l.id = :id")
  DuelQueueLock lockQueue(@Param("id") Integer id);
}
