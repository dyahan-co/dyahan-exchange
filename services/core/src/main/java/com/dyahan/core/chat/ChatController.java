package com.dyahan.core.chat;

import com.dyahan.core.user.api.CurrentUserResolver;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/chat")
public class ChatController {
    private final ChatService chat;
    private final CurrentUserResolver users;

    public ChatController(ChatService chat, CurrentUserResolver users) {
        this.chat = chat;
        this.users = users;
    }

    @GetMapping("/threads")
    public List<ChatService.ThreadView> list(@RequestHeader(value = "Authorization", required = false) String auth) {
        return chat.threads(users.requireUserId(auth));
    }

    @PostMapping("/threads")
    public ChatService.ThreadView open(@RequestHeader(value = "Authorization", required = false) String auth,
                                       @RequestBody OpenThread request) {
        return chat.open(users.requireUserId(auth), request.nickname(), request.tradeId());
    }

    @GetMapping("/threads/{id}/messages")
    public ChatService.History history(@RequestHeader(value = "Authorization", required = false) String auth,
                                       @PathVariable UUID id, @RequestParam(required = false) Long before,
                                       @RequestParam(required = false) Long after) {
        return chat.history(users.requireUserId(auth), id, before, after);
    }

    @PostMapping("/threads/{id}/messages")
    public ChatService.Message send(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @PathVariable UUID id, @Valid @RequestBody SendMessage request) {
        return chat.send(users.requireUserId(auth), id, request.clientId(), request.body());
    }

    public record OpenThread(String nickname, UUID tradeId) {}
    public record SendMessage(@NotNull UUID clientId, @NotNull @Size(max = 2000) String body) {}
}
