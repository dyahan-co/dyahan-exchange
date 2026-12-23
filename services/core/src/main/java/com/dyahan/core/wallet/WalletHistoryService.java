package com.dyahan.core.wallet;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class WalletHistoryService {
  private final JdbcTemplate db;

  public WalletHistoryService(JdbcTemplate db) {
    this.db = db;
  }

  public record Entry(UUID id, String type, String currency, String deltaMinor, OffsetDateTime createdAt) {}

  @Transactional(readOnly = true)
  public List<Entry> recent(UUID userId, int offset) {
    return db.query("""
      SELECT t.id, t.operation_type, p.currency, p.delta_minor, t.created_at
      FROM postings p
      JOIN accounts a ON a.id = p.account_id
      JOIN journal_transactions t ON t.id = p.transaction_id
      WHERE a.owner_id = ? AND a.account_type = 'USER'
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 100 OFFSET ?
      """, (rs, row) -> new Entry(rs.getObject("id", UUID.class),
        rs.getString("operation_type"), rs.getString("currency"),
        Long.toString(rs.getLong("delta_minor")), rs.getObject("created_at", OffsetDateTime.class)), userId, offset);
  }
}
