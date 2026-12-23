package com.dyahan.core.duel;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DuelVoteRepository extends JpaRepository<DuelVote, UUID> {

  List<DuelVote> findByDuelIdOrderByCreatedAtAscIdAsc(UUID duelId);

  Optional<DuelVote> findByDuelIdAndUserId(UUID duelId, UUID userId);

  int countByDuelIdAndSide(UUID duelId, String side);

  @Query("""
    select count(v)
    from DuelVote v
    where v.userId = :userId
      and exists (
        select d.id
        from Duel d
        where d.id = v.duelId
          and d.status in ('ANSWERING', 'VOTING')
      )
    """)
  long countActiveVotesForUser(@Param("userId") UUID userId);
}
