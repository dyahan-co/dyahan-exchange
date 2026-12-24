package com.dyahan.core.chat;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ChatService {
    private static final int PAGE_SIZE = 50;
    private static final String THREADS = """
        SELECT t.id, u.nickname AS peer, t.trade_id,
               last_msg.body AS last_message, last_msg.created_at AS last_at
        FROM chat_threads t
        JOIN users u ON u.id = CASE WHEN t.user_a = :me THEN t.user_b ELSE t.user_a END
        LEFT JOIN LATERAL (
            SELECT body, created_at FROM chat_messages
            WHERE thread_id = t.id ORDER BY id DESC LIMIT 1
        ) last_msg ON true
        WHERE (t.user_a = :me OR t.user_b = :me)
        """;
  private static final String MESSAGES = """
    SELECT id, sender_id, body, created_at,
           EXISTS (
               SELECT 1 FROM chat_photos p
               WHERE p.message_id = chat_messages.id
           ) AS has_photo
    FROM chat_messages WHERE thread_id = :thread
    """;
    private final JdbcClient db;

    public ChatService(JdbcClient db) {
        this.db = db;
    }

    public List<ThreadView> threads(UUID me) {
        return db.sql(THREADS + " ORDER BY last_at DESC NULLS LAST, t.id")
                .param("me", me).query(ChatService::thread).list();
    }

    @Transactional
    public ThreadView open(UUID me, String nickname, UUID tradeId) {
        UUID peer;
        if (tradeId == null) {
            if (nickname == null || nickname.isBlank() || nickname.strip().length() > 24) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Укажите никнейм");
            }
            peer = db.sql("SELECT id FROM users WHERE nickname_normalized = :name AND status = 'ACTIVE'")
                    .param("name", nickname.strip().toLowerCase(Locale.ROOT))
                    .query(UUID.class).optional().orElseThrow(ChatService::notFound);
        } else {
            peer = db.sql("""
                SELECT CASE WHEN o.owner_id = :me THEN t.taker_id ELSE o.owner_id END
                FROM p2p_trades t JOIN p2p_offers o ON o.id = t.offer_id
                WHERE t.id = :trade AND (o.owner_id = :me OR t.taker_id = :me)
                """).param("me", me).param("trade", tradeId)
                    .query(UUID.class).optional().orElseThrow(ChatService::notFound);
        }
        if (me.equals(peer)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Выберите другого игрока");
        }
        String conflictTarget = tradeId == null
                ? "(user_a, user_b) WHERE trade_id IS NULL"
                : "(trade_id) WHERE trade_id IS NOT NULL";
        UUID id = db.sql("""

            INSERT INTO chat_threads (user_a, user_b, trade_id)
            VALUES (LEAST(:me, :peer), GREATEST(:me, :peer), :trade)
            ON CONFLICT %s DO UPDATE SET user_a = chat_threads.user_a
            RETURNING id
            """.formatted(conflictTarget)).param("me", me).param("peer", peer).param("trade", tradeId, java.sql.Types.OTHER)
                .query(UUID.class).single();
        return db.sql(THREADS + " AND t.id = :id").param("me", me).param("id", id)
                .query(ChatService::thread).single();
    }

    @Transactional(readOnly = true)
    public History history(UUID me, UUID thread, Long before, Long after) {
        requireMember(me, thread, false);
        if (before != null && after != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Укажите только один курсор");
        }
        String filter = before != null ? " AND id < :cursor" : after != null ? " AND id > :cursor" : "";
        String order = after == null ? " ORDER BY id DESC" : " ORDER BY id ASC";
        var query = db.sql(MESSAGES + filter + order + " LIMIT " + (PAGE_SIZE + 1))
                .param("thread", thread);
        if (before != null || after != null) {
            query.param("cursor", before != null ? before : after);
        }
        var rows = new ArrayList<>(query.query(ChatService::message).list());
        boolean more = rows.size() > PAGE_SIZE;
        if (more) {
            rows.remove(PAGE_SIZE);
        }
        if (after == null) {
            Collections.reverse(rows);
        }
        return new History(rows, more);
    }

    @Transactional
    public Message send(UUID me, UUID thread, UUID clientId, String text) {
        requireMember(me, thread, true);
        String body = text.strip();
        if (body.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Введите сообщение");
        }
        db.sql("""
            INSERT INTO chat_messages (thread_id, sender_id, client_id, body)
            VALUES (:thread, :me, :client, :body)
            ON CONFLICT (thread_id, sender_id, client_id) DO NOTHING
            """).param("thread", thread).param("me", me).param("client", clientId)
                .param("body", body).update();
        Message message = db.sql(MESSAGES + " AND sender_id = :me AND client_id = :client")
                .param("thread", thread).param("me", me).param("client", clientId)
                .query(ChatService::message).single();
        if (!message.body().equals(body)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ключ отправки уже использован");
        }
        return message;
    }

    private void requireMember(UUID me, UUID thread, boolean lock) {
        db.sql("""
            SELECT id FROM chat_threads
            WHERE id = :thread AND (user_a = :me OR user_b = :me)
            """ + (lock ? " FOR UPDATE" : "")).param("thread", thread).param("me", me)
                .query(UUID.class).optional().orElseThrow(ChatService::notFound);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Диалог или собеседник не найден");
    }

    private static ThreadView thread(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new ThreadView(rs.getObject("id", UUID.class), rs.getString("peer"),
                rs.getObject("trade_id", UUID.class), rs.getString("last_message"),
                rs.getObject("last_at", OffsetDateTime.class));
    }

  private static Message message(java.sql.ResultSet rs, int row)
    throws java.sql.SQLException {
    return new Message(
      rs.getString("id"),
      rs.getObject("sender_id", UUID.class),
      rs.getString("body"),
      rs.getObject("created_at", OffsetDateTime.class),
      rs.getBoolean("has_photo")
    );
  }

    public record ThreadView(UUID id, String peer, UUID tradeId, String lastMessage, OffsetDateTime lastAt) {}
  public record Message(
    String id,
    UUID senderId,
    String body,
    OffsetDateTime createdAt,
    boolean hasPhoto
  ) {}
    public record History(List<Message> messages, boolean hasMore) {}
}
