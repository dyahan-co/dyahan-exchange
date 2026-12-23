package com.dyahan.core.duel;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DuelRepository extends JpaRepository<Duel, UUID> {

  @Query("""
    select d
    from Duel d
    where d.status in ('WAITING', 'ANSWERING', 'VOTING')
      and (d.playerAId = :userId or d.playerBId = :userId)
    order by d.createdAt desc
    """)
  List<Duel> findActiveForUser(@Param("userId") UUID userId, Pageable pageable);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select d from Duel d where d.id = :id")
  Optional<Duel> findByIdForUpdate(@Param("id") UUID id);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("""
    select d
    from Duel d
    where d.status = 'WAITING'
      and d.playerAId <> :userId
      and d.answerDeadline > :now
    order by d.createdAt, d.id
    """)
  List<Duel> findWaitingForUpdate(
    @Param("userId") UUID userId,
    @Param("now") OffsetDateTime now,
    Pageable pageable
  );

  @Query("""
    select d
    from Duel d
    where d.status in ('ANSWERING', 'VOTING')
    order by d.createdAt desc
    """)
  List<Duel> findOpenDuels(Pageable pageable);

  @Query("""
    select d.id
    from Duel d
    where (d.status in ('WAITING', 'ANSWERING') and d.answerDeadline <= :now)
       or (d.status = 'VOTING' and d.votingDeadline <= :now)
    order by d.createdAt, d.id
    """)
  List<UUID> findDueDuelIds(@Param("now") OffsetDateTime now, Pageable pageable);
}
