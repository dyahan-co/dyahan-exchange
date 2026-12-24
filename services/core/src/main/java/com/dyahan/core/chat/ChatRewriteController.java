package com.dyahan.core.chat;

import com.dyahan.core.user.api.CurrentUserResolver;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/chat/threads")
public class ChatRewriteController {
  private final ChatRewriteService rewrite;
  private final CurrentUserResolver users;

  public ChatRewriteController(
    ChatRewriteService rewrite,
    CurrentUserResolver users
  ) {
    this.rewrite = rewrite;
    this.users = users;
  }

  @PostMapping("/{threadId}/rewrite")
  public ResponseEntity<ChatRewriteService.RewriteResult> rewrite(
    @RequestHeader(value = "Authorization", required = false)
    String authorization,
    @PathVariable UUID threadId,
    @Valid @RequestBody RewriteRequest request
  ) {
    var result = rewrite.rewrite(
      users.requireUserId(authorization),
      threadId,
      request.text()
    );

    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore())
      .body(result);
  }

  public record RewriteRequest(
    @NotBlank @Size(max = 2000) String text
  ) {}
}
