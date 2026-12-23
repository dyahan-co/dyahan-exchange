package com.dyahan.core.bank;

import com.dyahan.core.user.api.CurrentUserResolver;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/bank/loans")
public class BankController {
  private final BankService bank;
  private final CurrentUserResolver users;
  public BankController(BankService bank, CurrentUserResolver users) {
    this.bank = bank;
    this.users = users;
  }
  @GetMapping("/board")
  public java.util.List<BankService.BoardEntry> board(@RequestParam(defaultValue="0") int offset) { return bank.board(offset); }

  @GetMapping("/active")
  public BankService.Loan active(@RequestHeader(value="Authorization", required=false) String auth) {
    return bank.current(users.requireUserId(auth));
  }
  @PostMapping
  public BankService.Loan issue(@RequestHeader(value="Authorization", required=false) String auth,
      @RequestHeader("Idempotency-Key") UUID key) {
    return bank.issue(users.requireUserId(auth),key);
  }
  @PostMapping("/{id}/demo-reset")
  public BankService.Loan reset(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return bank.resetDemo(users.requireUserId(auth), id);
  }
  @PostMapping("/{id}/repay")
  public BankService.Loan repay(@RequestHeader(value="Authorization", required=false) String auth, @PathVariable UUID id) {
    return bank.repay(users.requireUserId(auth),id);
  }
}
