package com.dyahan.core.wallet.api;

import com.dyahan.core.user.UserRestrictionService;
import com.dyahan.core.user.api.CurrentUserResolver;
import com.dyahan.core.wallet.WalletService;
import com.dyahan.core.wallet.WalletHistoryService;
import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.OffsetDateTime;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/wallet")
public class WalletController {

  private final WalletService walletService;
  private final WalletHistoryService historyService;
  private final CurrentUserResolver currentUserResolver;
  private final UserRestrictionService restrictionService;

  public WalletController(
    WalletService walletService,
    WalletHistoryService historyService,
    CurrentUserResolver currentUserResolver,
    UserRestrictionService restrictionService
  ) {
    this.walletService = walletService;
    this.historyService = historyService;
    this.currentUserResolver = currentUserResolver;
    this.restrictionService = restrictionService;
  }

  @GetMapping
  public WalletResponse getWallet(
    @RequestHeader(
      value = "Authorization",
      required = false
    )
    String authorization
  ) {
    UUID userId = currentUserResolver.requireUserId(
      authorization
    );

    WalletService.WalletSnapshot snapshot =
      walletService.getKumSnapshot(userId);

    WalletService.WalletSnapshot rub = walletService.getSnapshot(userId, "DRUB");

    OffsetDateTime p2pBlockedUntil = restrictionService
      .findP2pBlockedUntil(userId)
      .orElse(null);

    return new WalletResponse(
      "KUM",
      Long.toString(snapshot.balanceMinor()),
      Long.toString(snapshot.availableMinor()),
      Long.toString(snapshot.heldMinor()),
      p2pBlockedUntil, Long.toString(rub.availableMinor()), Long.toString(rub.heldMinor())
    );
  }

  @GetMapping("/history")
  public List<WalletHistoryService.Entry> history(
    @RequestHeader(value = "Authorization", required = false) String authorization,
    @RequestParam(defaultValue = "0") int offset
  ) {
    UUID userId = currentUserResolver.requireUserId(authorization);
    if (offset < 0 || offset > 10000000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    return historyService.recent(userId, offset);
  }

  public record WalletResponse(
    String currency,
    String balanceMinor,
    String availableMinor,
    String heldMinor,
    OffsetDateTime p2pBlockedUntil,
    String availableDrMinor,
    String heldDrMinor
  ) {
  }
}
