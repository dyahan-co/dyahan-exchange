package com.dyahan.core.chat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ChatPhotoService {
  private static final int MAX_BYTES = 5 * 1024 * 1024;
  private static final int MAX_DIMENSION = 8000;
  private static final long MAX_PIXELS = 16_000_000;

  private final JdbcClient db;

  public ChatPhotoService(JdbcClient db) {
    this.db = db;
  }

  @Transactional
  public ChatService.Message send(
    UUID me,
    UUID threadId,
    UUID clientId,
    String encoded
  ) {
    requireMember(me, threadId, true);

    byte[] source;
    try {
      source = Base64.getDecoder().decode(encoded);
    } catch (IllegalArgumentException exception) {
      throw invalidPhoto();
    }

    if (source.length == 0 || source.length > MAX_BYTES) {
      throw invalidPhoto();
    }

    String hash = sha256(source);

    Long existing = db.sql("""
                SELECT id FROM chat_messages
                WHERE thread_id = :thread
                  AND sender_id = :sender
                  AND client_id = :client
                """)
      .param("thread", threadId)
      .param("sender", me)
      .param("client", clientId)
      .query(Long.class)
      .optional()
      .orElse(null);

    if (existing != null) {
      String previousHash = db.sql("""
                    SELECT source_hash FROM chat_photos
                    WHERE message_id = :id
                    """)
        .param("id", existing)
        .query(String.class)
        .optional()
        .orElse("");

      if (!previousHash.equals(hash)) {
        throw new ResponseStatusException(
          HttpStatus.CONFLICT,
          "Ключ отправки уже использован"
        );
      }

      return message(existing);
    }

    ValidatedPhoto photo = validateAndEncode(source);

    Long messageId = db.sql("""
                INSERT INTO chat_messages (
                    thread_id, sender_id, client_id, body
                )
                VALUES (:thread, :sender, :client, '📷 Фотография')
                RETURNING id
                """)
      .param("thread", threadId)
      .param("sender", me)
      .param("client", clientId)
      .query(Long.class)
      .single();

    db.sql("""
                INSERT INTO chat_photos (
                    message_id, content_type, image_bytes, source_hash
                )
                VALUES (:id, :type, :bytes, :hash)
                """)
      .param("id", messageId)
      .param("type", photo.contentType())
      .param("bytes", photo.bytes())
      .param("hash", hash)
      .update();

    return message(messageId);
  }

  @Transactional(readOnly = true)
  public PhotoView get(UUID me, UUID threadId, long messageId) {
    requireMember(me, threadId, false);

    return db.sql("""
                SELECT p.content_type, p.image_bytes
                FROM chat_photos p
                JOIN chat_messages m ON m.id = p.message_id
                WHERE m.id = :id AND m.thread_id = :thread
                """)
      .param("id", messageId)
      .param("thread", threadId)
      .query((rs, row) -> new PhotoView(
        rs.getString("content_type"),
        Base64.getEncoder().encodeToString(
          rs.getBytes("image_bytes")
        )
      ))
      .optional()
      .orElseThrow(ChatPhotoService::notFound);
  }

  private ChatService.Message message(long id) {
    return db.sql("""
                SELECT id, sender_id, body, created_at
                FROM chat_messages WHERE id = :id
                """)
      .param("id", id)
      .query((rs, row) -> new ChatService.Message(
        rs.getString("id"),
        rs.getObject("sender_id", UUID.class),
        rs.getString("body"),
        rs.getObject("created_at", OffsetDateTime.class),
        true
      ))
      .single();
  }

  private void requireMember(UUID me, UUID threadId, boolean lock) {
    db.sql("""
                SELECT id FROM chat_threads
                WHERE id = :thread AND (user_a = :me OR user_b = :me)
                """ + (lock ? " FOR UPDATE" : ""))
      .param("thread", threadId)
      .param("me", me)
      .query(UUID.class)
      .optional()
      .orElseThrow(ChatPhotoService::notFound);
  }

  private static ValidatedPhoto validateAndEncode(byte[] source) {
    try (ImageInputStream input = ImageIO.createImageInputStream(
      new ByteArrayInputStream(source)
    )) {
      if (input == null) {
        throw invalidPhoto();
      }

      var readers = ImageIO.getImageReaders(input);
      if (!readers.hasNext()) {
        throw invalidPhoto();
      }

      ImageReader reader = readers.next();
      try {
        reader.setInput(input, true, true);

        String format = reader.getFormatName()
          .toLowerCase(Locale.ROOT);

        if (!format.equals("png") && !format.equals("jpeg")) {
          throw invalidPhoto();
        }

        int width = reader.getWidth(0);
        int height = reader.getHeight(0);

        if (width < 1 || height < 1
          || width > MAX_DIMENSION
          || height > MAX_DIMENSION
          || (long) width * height > MAX_PIXELS) {
          throw invalidPhoto();
        }

        BufferedImage image = reader.read(0);
        if (image == null) {
          throw invalidPhoto();
        }

        // Повторное кодирование убирает EXIF и прочие метаданные.
        var output = new ByteArrayOutputStream();
        if (!ImageIO.write(image, format, output)) {
          throw invalidPhoto();
        }

        byte[] bytes = output.toByteArray();
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
          throw invalidPhoto();
        }

        return new ValidatedPhoto(
          format.equals("png") ? "image/png" : "image/jpeg",
          bytes
        );
      } finally {
        reader.dispose();
      }
    } catch (IOException exception) {
      throw invalidPhoto();
    }
  }

  private static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(bytes)
      );
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException(exception);
    }
  }

  private static ResponseStatusException invalidPhoto() {
    return new ResponseStatusException(
      HttpStatus.BAD_REQUEST,
      "Выберите JPEG или PNG до 5 МиБ и 16 мегапикселей"
    );
  }

  private static ResponseStatusException notFound() {
    return new ResponseStatusException(
      HttpStatus.NOT_FOUND,
      "Диалог или фотография не найдены"
    );
  }

  private record ValidatedPhoto(String contentType, byte[] bytes) {}

  public record PhotoView(String contentType, String base64) {}
}
