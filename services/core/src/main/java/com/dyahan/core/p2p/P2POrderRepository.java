package com.dyahan.core.p2p;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface P2POrderRepository extends JpaRepository<P2POrder, UUID> {

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select o from P2POrder o where o.id = :orderId")
  Optional<P2POrder> findByIdForUpdate(@Param("orderId") UUID orderId);

  Page<P2POrder> findByOwnerIdOrderByCreatedAtDesc(
    UUID ownerId,
    Pageable pageable
  );

  @Query(
    value = """
      select o from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.side = com.dyahan.core.p2p.P2POrderSide.SELL_KUM
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      order by o.priceDrubMinor asc, o.createdAt asc
      """,
    countQuery = """
      select count(o) from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.side = com.dyahan.core.p2p.P2POrderSide.SELL_KUM
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      """
  )
  Page<P2POrder> findOpenSellOrders(
    @Param("now") OffsetDateTime now,
    @Param("minQuantity") long minQuantity,
    @Param("maxPrice") long maxPrice,
    Pageable pageable
  );

  @Query(
    value = """
      select o from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.side = com.dyahan.core.p2p.P2POrderSide.BUY_KUM
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      order by o.priceDrubMinor desc, o.createdAt asc
      """,
    countQuery = """
      select count(o) from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.side = com.dyahan.core.p2p.P2POrderSide.BUY_KUM
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      """
  )
  Page<P2POrder> findOpenBuyOrders(
    @Param("now") OffsetDateTime now,
    @Param("minQuantity") long minQuantity,
    @Param("maxPrice") long maxPrice,
    Pageable pageable
  );

  @Query(
    value = """
      select o from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      order by o.createdAt desc
      """,
    countQuery = """
      select count(o) from P2POrder o
      where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
        and o.expiresAt > :now
        and o.quantityKum >= :minQuantity
        and o.priceDrubMinor <= :maxPrice
      """
  )
  Page<P2POrder> findOpenOrders(
    @Param("now") OffsetDateTime now,
    @Param("minQuantity") long minQuantity,
    @Param("maxPrice") long maxPrice,
    Pageable pageable
  );

  @Query("""
    select o.id from P2POrder o
    where o.status = com.dyahan.core.p2p.P2POrderStatus.OPEN
      and o.expiresAt <= :now
    order by o.expiresAt asc, o.id asc
    """)
  List<UUID> findDueOrderIds(
    @Param("now") OffsetDateTime now,
    Pageable pageable
  );
}
