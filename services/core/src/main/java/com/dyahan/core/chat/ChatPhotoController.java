package com.dyahan.core.chat;

import com.dyahan.core.user.api.CurrentUserResolver;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/chat/threads/{threadId}")
public class ChatPhotoController {
  private final ChatPhotoService photos;
  private final CurrentUserResolver users;

  public ChatPhotoController(
    ChatPhotoService photos,
    CurrentUserResolver users
  ) {
    this.photos = photos;
    this.users = users;
  }

  @PostMapping("/photos")
  public ResponseEntity<ChatService.Message> send(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @PathVariable UUID threadId,
    @Valid @RequestBody UploadPhoto request
  ) {
    var message = photos.send(
      users.requireUserId(authorization),
      threadId,
      request.clientId(),
      request.base64()
    );

    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore())
      .body(message);
  }

  @GetMapping("/messages/{messageId}/photo")
  public ResponseEntity<ChatPhotoService.PhotoView> get(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @PathVariable UUID threadId,
    @PathVariable long messageId
  ) {
    var photo = photos.get(
      users.requireUserId(authorization),
      threadId,
      messageId
    );

    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore())
      .body(photo);
  }

  public record UploadPhoto(
    @NotNull UUID clientId,
    @NotNull @Size(min = 1, max = 6990508) String base64
  ) {}
}
