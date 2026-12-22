package com.dyahan.core.p2p;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;
import java.util.Optional;

public interface P2PTradeRepository extends JpaRepository<P2PTrade, UUID> {

  Optional<P2PTrade> findByOrderId(UUID orderId);

  Page<P2PTrade> findByBuyerIdOrSellerIdOrderBySettledAtDesc(
    UUID buyerId,
    UUID sellerId,
    Pageable pageable
  );
}
