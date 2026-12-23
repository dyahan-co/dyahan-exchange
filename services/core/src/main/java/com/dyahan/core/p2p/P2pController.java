package com.dyahan.core.p2p;

import com.dyahan.core.user.api.CurrentUserResolver;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/p2p")
public class P2pController {
  private final P2pService service;
  private final CurrentUserResolver users;

  public P2pController(P2pService service, CurrentUserResolver users) {
    this.service = service;
    this.users = users;
  }

  public record CreateOffer(String side, long quantity, long price, String terms) {}

  @GetMapping("/offers")
  public List<P2pService.Offer> offers(@RequestHeader(value="Authorization", required=false) String auth) {
    users.requireUserId(auth);
    return service.book();
  }

  @PostMapping("/offers")
  public P2pService.Offer create(@RequestHeader(value="Authorization", required=false) String auth,
      @RequestHeader("Idempotency-Key") UUID key, @RequestBody CreateOffer body) {
    return service.create(users.requireUserId(auth), key, body.side(), body.quantity(), body.price(), body.terms());
  }

  @PostMapping("/offers/{id}/cancel")
  public P2pService.Offer cancel(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return service.cancel(users.requireUserId(auth), id);
  }

  @PostMapping("/offers/{id}/take")
  public P2pService.Trade take(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return service.take(users.requireUserId(auth), id);
  }

  @GetMapping("/trades")
  public List<P2pService.Trade> trades(@RequestHeader(value="Authorization", required=false) String auth) {
    return service.trades(users.requireUserId(auth));
  }

  @GetMapping("/trades/{id}")
  public P2pService.Trade trade(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return service.tradeFor(users.requireUserId(auth), id);
  }

  @PostMapping("/trades/{id}/confirm")
  public P2pService.Trade confirm(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return service.confirm(users.requireUserId(auth), id);
  }

  @PostMapping("/trades/{id}/cancel")
  public P2pService.Trade cancelTrade(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return service.cancelTrade(users.requireUserId(auth), id);
  }
}
