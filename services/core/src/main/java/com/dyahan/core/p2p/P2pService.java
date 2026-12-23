package com.dyahan.core.p2p;

import com.dyahan.core.user.UserRestrictionService;
import com.dyahan.core.bank.BankService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class P2pService {
  private final BankService bank;
  private final JdbcTemplate db;
  private final UserRestrictionService restrictions;
  private final TransactionTemplate transactions;

  public P2pService(JdbcTemplate db, UserRestrictionService restrictions, TransactionTemplate transactions, BankService bank) {
    this.bank = bank;
    this.db = db;
    this.restrictions = restrictions;
    this.transactions = transactions;
  }

  public record Offer(UUID id, UUID ownerId, String nickname, String side,
                      long quantity, long price, String terms, String status, OffsetDateTime expiresAt) {}
  public record Trade(UUID id, Offer offer, UUID takerId, String status,
                      boolean makerConfirmed, boolean takerConfirmed, OffsetDateTime expiresAt) {}
  private record Account(UUID id, UUID owner, String currency, long balance, long held) {}

  private final org.springframework.jdbc.core.RowMapper<Offer> offerMapper = (r, n) ->
    new Offer(r.getObject("id", UUID.class), r.getObject("owner_id", UUID.class),
      r.getString("nickname"), r.getString("side"), r.getLong("quantity"),
      r.getLong("price"), r.getString("terms"), r.getString("status"), r.getObject("expires_at", OffsetDateTime.class));

  public List<Offer> book() {
    return db.query("SELECT o.*, u.nickname FROM p2p_offers o JOIN users u ON u.id=o.owner_id WHERE o.status='OPEN' AND o.expires_at>now() ORDER BY o.price, o.created_at", offerMapper);
  }

  private Offer offer(UUID id, boolean lock) {
    return db.query("SELECT o.*, u.nickname FROM p2p_offers o JOIN users u ON u.id=o.owner_id WHERE o.id=?" +
      (lock ? " FOR UPDATE OF o" : ""), offerMapper, id).stream().findFirst()
      .orElseThrow(() -> new IllegalArgumentException("Заявка не найдена"));
  }

  private static ResponseStatusException conflict(String message) {
    return new ResponseStatusException(HttpStatus.CONFLICT, message);
  }

  private void allowed(UUID user) {
    if (bank.overdue(user)) throw conflict("Погасите просроченный кредит для торговли");
    if (restrictions.findP2pBlockedUntil(user).isPresent()) {
      throw conflict("P2P временно заблокирован");
    }
  }

  private Account account(UUID user, String currency) {
    return db.queryForObject("SELECT id, owner_id, currency, balance_minor, held_minor FROM accounts WHERE owner_id=? AND currency=? FOR UPDATE",
      (r,n) -> new Account(r.getObject("id", UUID.class), r.getObject("owner_id", UUID.class),
        r.getString("currency"), r.getLong("balance_minor"), r.getLong("held_minor")), user, currency);
  }

  private void reserve(Account a, long amount, String reason, UUID entity, OffsetDateTime expires) {
    if (amount <= 0 || a.balance - a.held < amount) throw conflict("Недостаточно средств");
    db.update("UPDATE accounts SET held_minor=held_minor+?, version=version+1 WHERE id=?", amount, a.id);
    db.update("INSERT INTO holds(id,account_id,amount_minor,reason,entity_id,expires_at) VALUES (?,?,?,?,?,?)",
      UUID.randomUUID(), a.id, amount, reason, entity, expires);
  }

  private void release(Account a, long amount, String reason, UUID entity, boolean capture) {
    if (amount <= 0 || a.held < amount) throw conflict("Резерв отсутствует");
    int updated = db.update("UPDATE holds SET status=?,closed_at=now() WHERE account_id=? AND amount_minor=? AND reason=? AND entity_id=? AND status='ACTIVE'",
      capture ? "CAPTURED" : "RELEASED", a.id, amount, reason, entity);
    if (updated != 1) throw conflict("Резерв отсутствует");
    db.update("UPDATE accounts SET held_minor=held_minor-?, version=version+1 WHERE id=?", amount, a.id);
  }

  private long cost(Offer o) { return Math.multiplyExact(o.quantity, o.price); }
  private String currency(Offer o) { return o.side.equals("SELL") ? "KUM" : "DRUB"; }
  private long amount(Offer o) { return o.side.equals("SELL") ? o.quantity : cost(o); }

  @Transactional
  public Offer create(UUID user, UUID key, String side, long quantity, long price, String terms) {
    if (key == null || !("SELL".equals(side) || "BUY".equals(side)) || quantity <= 0 || price <= 0)
      throw new IllegalArgumentException("Некорректная заявка");
    terms = terms == null ? "" : terms.trim();
    if (terms.length() > 500) throw new IllegalArgumentException("Слишком длинные условия");
    try { Math.multiplyExact(quantity, price); }
    catch (ArithmeticException e) { throw new IllegalArgumentException("Сумма слишком велика"); }
    allowed(user);
    account(user, side.equals("SELL") ? "KUM" : "DRUB");
    List<UUID> existing = db.query("SELECT id FROM p2p_offers WHERE owner_id=? AND request_key=?",
      (r,n) -> r.getObject(1, UUID.class), user, key);
    if (!existing.isEmpty()) {
      Offer old = offer(existing.get(0), false);
      if (!old.side.equals(side) || old.quantity != quantity || old.price != price || !old.terms.equals(terms))
        throw conflict("Ключ запроса уже использован");
      return old;
    }
    UUID id = UUID.randomUUID();
    Account a = account(user, side.equals("SELL") ? "KUM" : "DRUB");
    reserve(a, side.equals("SELL") ? quantity : Math.multiplyExact(quantity, price), "P2P_OFFER", id, OffsetDateTime.now(ZoneOffset.UTC).plusHours(24));
    db.update("INSERT INTO p2p_offers(id,owner_id,request_key,side,quantity,price,terms,status,expires_at) VALUES (?,?,?,?,?,?,?,'OPEN',now()+interval '24 hours')",
      id,user,key,side,quantity,price,terms);
    return offer(id, false);
  }

  @Transactional
  public Offer cancel(UUID user, UUID id) {
    Offer o = offer(id, true);
    if (!o.ownerId.equals(user)) throw new IllegalArgumentException("Нет доступа к заявке");
    if (o.status.equals("CANCELLED")) return o;
    if (!o.status.equals("OPEN")) throw conflict("Заявка уже закрыта");
    release(account(user, currency(o)), amount(o), "P2P_OFFER", o.id, false);
    db.update("UPDATE p2p_offers SET status='CANCELLED' WHERE id=?", id);
    return offer(id, false);
  }

  @Transactional
  public Trade take(UUID user, UUID id) {
    allowed(user);
    Offer o = offer(id, true);
    allowed(o.ownerId);
    if (o.ownerId.equals(user)) throw new IllegalArgumentException("Нельзя принять свою заявку");
    if (o.status.equals("TRADING")) {
      Trade t = tradeByOffer(id);
      if (t.takerId.equals(user)) return t;
    }
    if (!o.status.equals("OPEN") || !o.expiresAt.isAfter(OffsetDateTime.now(ZoneOffset.UTC)))
      throw conflict("Заявка недоступна");
    Account a = account(user, o.side.equals("SELL") ? "DRUB" : "KUM");
    UUID tradeId = UUID.randomUUID();
    reserve(a, o.side.equals("SELL") ? cost(o) : o.quantity, "P2P_TRADE", tradeId,
      OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(15));
    db.update("INSERT INTO p2p_trades(id,offer_id,taker_id,status,expires_at) VALUES (?,?,?,'ACTIVE',now()+interval '15 minutes')", tradeId,id,user);
    db.update("UPDATE p2p_offers SET status='TRADING' WHERE id=?", id);
    return trade(tradeId);
  }

  public Trade trade(UUID id) {
    return db.queryForObject("SELECT * FROM p2p_trades WHERE id=?", (r,n) ->
      new Trade(id, offer(r.getObject("offer_id", UUID.class), false), r.getObject("taker_id", UUID.class),
        r.getString("status"), r.getBoolean("maker_confirmed"), r.getBoolean("taker_confirmed"),
        r.getObject("expires_at", OffsetDateTime.class)), id);
  }

  public Trade tradeFor(UUID user, UUID id) {
    Trade t = trade(id);
    if (!t.offer.ownerId.equals(user) && !t.takerId.equals(user))
      throw new IllegalArgumentException("Нет доступа к сделке");
    return t;
  }

  public List<Trade> trades(UUID user) {
    return db.query("SELECT t.id FROM p2p_trades t JOIN p2p_offers o ON o.id=t.offer_id WHERE t.taker_id=? OR o.owner_id=? ORDER BY t.created_at DESC",
      (r,n) -> r.getObject(1, UUID.class), user, user).stream().map(this::trade).toList();
  }

  private static String hash(String value) {
    try {
      return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
        .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private Trade tradeByOffer(UUID id) {
    UUID tradeId = db.queryForObject("SELECT id FROM p2p_trades WHERE offer_id=?", UUID.class, id);
    return trade(tradeId);
  }

  @Transactional
  public Trade confirm(UUID user, UUID id) {
    Trade initial = trade(id);
    Offer o = offer(initial.offer.id, true);
    Trade t = trade(id);
    boolean maker = o.ownerId.equals(user);
    if (!maker && !t.takerId.equals(user)) throw new IllegalArgumentException("Нет доступа к сделке");
    if (t.status.equals("COMPLETED")) return t;
    if (!t.status.equals("ACTIVE") || !t.expiresAt.isAfter(OffsetDateTime.now(ZoneOffset.UTC)))
      throw conflict("Сделка закрыта");
    allowed(user);
    bank.requireEconomicAccess(o.ownerId);
    bank.requireEconomicAccess(t.takerId);
    db.update(maker ? "UPDATE p2p_trades SET maker_confirmed=true WHERE id=?" :
      "UPDATE p2p_trades SET taker_confirmed=true WHERE id=?", id);
    t = trade(id);
    if (t.makerConfirmed && t.takerConfirmed) {
      UUID seller = o.side.equals("SELL") ? o.ownerId : t.takerId;
      UUID buyer = o.side.equals("BUY") ? o.ownerId : t.takerId;
      List<UUID> users = java.util.stream.Stream.of(seller, buyer).sorted().toList();
      for (UUID u : users) {
        account(u, "DRUB");
        account(u, "KUM");
      }
      Account sk = account(seller, "KUM"), bd = account(buyer, "DRUB");
      Account bk = account(buyer, "KUM"), sd = account(seller, "DRUB");
      release(sk, o.quantity, o.side.equals("SELL") ? "P2P_OFFER" : "P2P_TRADE", o.side.equals("SELL") ? o.id : t.id, true);
      release(bd, cost(o), o.side.equals("BUY") ? "P2P_OFFER" : "P2P_TRADE", o.side.equals("BUY") ? o.id : t.id, true);
      transfer(id, sk, bk, o.quantity);
      transfer(id, bd, sd, cost(o));
      db.update("UPDATE p2p_trades SET status='COMPLETED' WHERE id=?", id);
      db.update("UPDATE p2p_offers SET status='COMPLETED' WHERE id=?", o.id);
    }
    return trade(id);
  }

  private void transfer(UUID id, Account from, Account to, long amount) {
    db.update("UPDATE accounts SET balance_minor=balance_minor-?,version=version+1 WHERE id=?", amount, from.id);
    db.update("UPDATE accounts SET balance_minor=balance_minor+?,version=version+1 WHERE id=?", amount, to.id);
    UUID transaction = UUID.randomUUID();
    String key = "p2p:" + id + ":" + from.currency;
    db.update("INSERT INTO journal_transactions(id,actor_id,operation_type,entity_id,idempotency_key,request_hash) VALUES (?,?,'P2P_TRADE',?,?,?)",
      transaction, from.owner, id, key, hash(key));
    db.update("INSERT INTO postings(id,transaction_id,account_id,currency,delta_minor) VALUES (?,?,?,?,?),(?,?,?,?,?)",
      UUID.randomUUID(),transaction,from.id,from.currency,-amount,UUID.randomUUID(),transaction,to.id,to.currency,amount);
  }

  @Transactional
  public Trade cancelTrade(UUID user, UUID id) {
    Trade initial = trade(id);
    Offer o = offer(initial.offer.id, true);
    Trade t = trade(id);
    if (!o.ownerId.equals(user) && !t.takerId.equals(user)) throw new IllegalArgumentException("Нет доступа к сделке");
    if (t.status.equals("CANCELLED")) return t;
    if (!t.status.equals("ACTIVE")) throw conflict("Сделка закрыта");
    closeTrade(o, t, "CANCELLED");
    return trade(id);
  }

  private void lockParticipants(Offer o, Trade t) {
    for (UUID user : java.util.stream.Stream.of(o.ownerId, t.takerId).sorted().toList()) {
      account(user, "DRUB");
      account(user, "KUM");
    }
  }

  private void closeTrade(Offer o, Trade t, String status) {
    lockParticipants(o, t);
    release(account(t.takerId, o.side.equals("SELL") ? "DRUB" : "KUM"),
      o.side.equals("SELL") ? cost(o) : o.quantity, "P2P_TRADE", t.id, false);
    release(account(o.ownerId, currency(o)), amount(o), "P2P_OFFER", o.id, false);
    db.update("UPDATE p2p_trades SET status=? WHERE id=?", status, t.id);
    db.update("UPDATE p2p_offers SET status=? WHERE id=?", status, o.id);
  }

  @Scheduled(fixedDelay = 60000)
  public void expire() {
    List<UUID> ids = db.query("SELECT id FROM p2p_offers WHERE status='OPEN' AND expires_at<=now() OR status='TRADING' AND (expires_at<=now() OR EXISTS (SELECT 1 FROM p2p_trades t WHERE t.offer_id=p2p_offers.id AND t.status='ACTIVE' AND t.expires_at<=now()))",
      (r,n) -> r.getObject(1, UUID.class));
    for (UUID id : ids) {
      transactions.executeWithoutResult(tx -> {
        Offer o = offer(id, true);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        if (o.status.equals("TRADING")) {
          Trade t = tradeByOffer(id);
          if (!o.expiresAt.isAfter(now) || !t.expiresAt.isAfter(now)) closeTrade(o, t, "EXPIRED");
        } else if (o.status.equals("OPEN") && !o.expiresAt.isAfter(now)) {
          release(account(o.ownerId, currency(o)), amount(o), "P2P_OFFER", o.id, false);
          db.update("UPDATE p2p_offers SET status='EXPIRED' WHERE id=?", id);
        }
      });
    }
  }
}
