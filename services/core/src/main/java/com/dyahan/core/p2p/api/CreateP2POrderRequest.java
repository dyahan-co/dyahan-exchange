package com.dyahan.core.p2p.api;

import com.dyahan.core.p2p.P2POrderSide;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CreateP2POrderRequest(
  @NotNull P2POrderSide side,
  @Positive @Max(1_000_000) long quantityKum,
  @NotNull
  @DecimalMin("0.01")
  @Digits(integer = 10, fraction = 2)
  BigDecimal priceDrub,
  @Size(max = 500) String comment
) {
}
