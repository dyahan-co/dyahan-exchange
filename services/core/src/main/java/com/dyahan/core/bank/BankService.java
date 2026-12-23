package com.dyahan.core.bank;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

@Service
public class BankService {
  private final JdbcTemplate db;
  private final boolean demoResetEnabled;
  public BankService(JdbcTemplate db, @org.springframework.beans.factory.annotation.Value("${bank.demo-reset-enabled:false}") boolean demoResetEnabled) {
    this.db = db;
    this.demoResetEnabled = demoResetEnabled;
  }

  public record Loan(UUID id, long amount, String status, OffsetDateTime dueAt, boolean demoResetAvailable) {}
  private record Account(UUID id, long balance, long held) {}

  private Loan mapLoan(java.sql.ResultSet r, int n) throws java.sql.SQLException {
    return new Loan(r.getObject("id", UUID.class), r.getLong("amount"),
      r.getBoolean("reset") ? "RESET" : r.getBoolean("repaid") ? "REPAID" : r.getBoolean("overdue") ? "OVERDUE" : "ACTIVE",
      r.getObject("due_at", OffsetDateTime.class), demoResetEnabled && r.getBoolean("overdue") && !r.getBoolean("repaid") && !r.getBoolean("reset"));
  }

  private List<Loan> loans(String condition, Object... args) {
    return db.query("SELECT id, amount, due_at, repaid_at IS NOT NULL AS repaid, reset_at IS NOT NULL AS reset, due_at <= now() AS overdue FROM bank_loans WHERE " + condition, this::mapLoan, args);
  }

  public Loan current(UUID user) {
    return loans("user_id=? AND repaid_at IS NULL AND reset_at IS NULL", user).stream().findFirst().orElse(null);
  }

  public boolean overdue(UUID user) {
    return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM bank_loans WHERE user_id=? AND repaid_at IS NULL AND reset_at IS NULL AND due_at <= now())", Boolean.class, user));
  }

  public record BoardEntry(String nickname, OffsetDateTime dueAt) {}

  public List<BoardEntry> board() { return board(0); }

  public List<BoardEntry> board(int offset) {
    if (offset < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректное смещение");
    return db.query("""
      SELECT u.nickname, b.due_at FROM bank_loans b JOIN users u ON u.id=b.user_id
      WHERE b.repaid_at IS NULL AND b.reset_at IS NULL AND b.due_at <= now() ORDER BY b.due_at, b.id LIMIT 100 OFFSET ?
      """, (r, n) -> new BoardEntry(r.getString("nickname"), r.getObject("due_at", OffsetDateTime.class)), offset);
  }

  public void requireEconomicAccess(UUID user) {
    if (overdue(user)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,
      "Статус SCAM. Погасите просроченный кредит для экономических действий");
  }

  public void requireRecoveryGuessAccess(UUID user) {
    if (!overdue(user)) return;
    Long rewards = db.queryForObject("""
      SELECT count(*) FROM journal_transactions
      WHERE actor_id=? AND operation_type='GUESS_REWARD'
        AND created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
      """, Long.class, user);
    if (rewards != null && rewards >= 10) {
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
        "Дневной лимит наград для восстановления исчерпан. Попробуйте после 00:00 UTC");
    }
  }

  private static ResponseStatusException conflict(String message) {
    return new ResponseStatusException(HttpStatus.CONFLICT, message);
  }

  private List<Account> lockAccounts(UUID user) {
    return db.query("""
      SELECT id, balance_minor, held_minor FROM accounts
      WHERE (owner_id=? AND account_type='USER' AND currency='KUM')
         OR (account_type='SYSTEM' AND system_code='KUM_ISSUANCE' AND currency='KUM')
      ORDER BY id FOR UPDATE
      """, (r,n) -> new Account(r.getObject("id", UUID.class), r.getLong("balance_minor"), r.getLong("held_minor")), user);
  }

  private UUID playerAccount(UUID user) {
    return db.queryForObject("SELECT id FROM accounts WHERE owner_id=? AND currency='KUM' AND account_type='USER'", UUID.class, user);
  }

  private void transfer(UUID user, UUID loan, List<Account> accounts, long delta, String operation) {
    if (accounts.size() != 2) throw new IllegalStateException("Счёт не найден");
    UUID player = playerAccount(user);
    UUID system = accounts.stream().map(Account::id).filter(id -> !id.equals(player)).findFirst().orElseThrow();
    db.update("UPDATE accounts SET balance_minor=balance_minor+?, version=version+1 WHERE id=?", delta, player);
    db.update("UPDATE accounts SET balance_minor=balance_minor-?, version=version+1 WHERE id=?", delta, system);
    UUID transaction = UUID.randomUUID();
    String key = operation + ":" + loan;
    String hash;
    try {
      hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    db.update("INSERT INTO journal_transactions(id,actor_id,operation_type,entity_id,idempotency_key,request_hash) VALUES (?,?,?,?,?,?)",
      transaction,user,operation,loan,key,hash);
    db.update("INSERT INTO postings(id,transaction_id,account_id,currency,delta_minor) VALUES (?,?,?,'KUM',?),(?,?,?,'KUM',?)",
      UUID.randomUUID(),transaction,player,delta,UUID.randomUUID(),transaction,system,-delta);
  }

  @Transactional
  public Loan issue(UUID user, UUID key) {
    if (key == null) throw new IllegalArgumentException("Не указан ключ запроса");
    List<Account> accounts = lockAccounts(user);
    var previous = loans("user_id=? AND request_key=?", user, key);
    if (!previous.isEmpty()) return previous.get(0);
    if (current(user) != null) throw conflict("У вас уже есть непогашенный кредит");
    UUID player = playerAccount(user);
    Account account = accounts.stream().filter(a -> a.id.equals(player)).findFirst().orElseThrow();
    if (account.balance != 0 || account.held != 0) throw conflict("Для кредита нужен нулевой баланс без резервов");
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO bank_loans(id,user_id,request_key,amount,due_at) VALUES (?,?,?,10,now()+interval '24 hours')", id,user,key);
    transfer(user,id,accounts,10,"LOAN_ISSUE");
    return loans("id=?",id).get(0);
  }

  @Transactional
  public Loan resetDemo(UUID user, UUID id) {
    if (!demoResetEnabled) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Демо-сброс отключён");
    lockAccounts(user);
    var found = loans("user_id=? AND id=?", user, id);
    if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Кредит не найден");
    Loan loan = found.get(0);
    if (loan.status.equals("RESET")) return loan;
    if (!loan.status.equals("OVERDUE")) throw conflict("Сброс доступен только при просрочке");
    db.update("UPDATE bank_loans SET reset_at=now() WHERE id=?", id);
    return loans("id=?", id).get(0);
  }

  @Transactional
  public Loan repay(UUID user, UUID id) {
    List<Account> accounts = lockAccounts(user);
    var found = loans("user_id=? AND id=?", user,id);
    if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Кредит не найден");
    Loan loan = found.get(0);
    if (loan.status.equals("REPAID")) return loan;
    if (loan.status.equals("RESET")) throw conflict("Кредит сброшен");
    UUID player = playerAccount(user);
    Account account = accounts.stream().filter(a -> a.id.equals(player)).findFirst().orElseThrow();
    if (account.balance - account.held < loan.amount) throw conflict("Недостаточно доступных КУМ для погашения");
    transfer(user,id,accounts,-loan.amount,"LOAN_REPAY");
    db.update("UPDATE bank_loans SET repaid_at=now() WHERE id=?",id);
    return loans("id=?",id).get(0);
  }
}
