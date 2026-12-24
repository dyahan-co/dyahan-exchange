package com.dyahan.core.chat;

import com.dyahan.core.p2p.P2pService;
import com.dyahan.core.user.UserRegistrationService;
import com.dyahan.core.user.api.RegisterRequest;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class ChatIntegrationTest {
    @Autowired private ChatService chat;
    @Autowired private P2pService p2p;
    @Autowired private UserRegistrationService registration;

    record Player(UUID id, String nickname) {}

    private Player player() {
        String nickname = "chat_" + UUID.randomUUID().toString().substring(0, 12);
        return new Player(registration.register(new RegisterRequest(nickname, "password123", true)).userId(), nickname);
    }

    @Test
    void bothParticipantsSeeOneMessageAndOutsiderCannotReadOrWrite() {
        var alice = player();
        var bob = player();
        var outsider = player();
        UUID thread = chat.open(alice.id(), bob.nickname(), null).id();
        assertEquals(thread, chat.open(bob.id(), alice.nickname(), null).id());
        UUID clientId = UUID.randomUUID();
        var sent = chat.send(alice.id(), thread, clientId, "Привет");
        assertEquals(sent, chat.send(alice.id(), thread, clientId, "Привет"));
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> chat.send(alice.id(), thread, clientId, "Другой текст")).getStatusCode().value());
        assertEquals(java.util.List.of(sent), chat.history(bob.id(), thread, null, null).messages());
        var next = chat.send(bob.id(), thread, UUID.randomUUID(), "Ответ");
        assertEquals(java.util.List.of(next),
                chat.history(alice.id(), thread, null, Long.valueOf(sent.id())).messages());
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> chat.history(outsider.id(), thread, null, null)).getStatusCode().value());
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> chat.send(outsider.id(), thread, UUID.randomUUID(), "Чужой чат")).getStatusCode().value());
    }

    @Test
    void tradeParticipantsShareAnIsolatedConversation() {
        var maker = player();
        var taker = player();
        var outsider = player();
        var offer = p2p.create(maker.id(), UUID.randomUUID(), "SELL", 1, 42, "");
        UUID trade = p2p.take(taker.id(), offer.id()).id();
        var direct = chat.open(maker.id(), taker.nickname(), null);
        var scoped = chat.open(maker.id(), null, trade);
        assertNotEquals(direct.id(), scoped.id());
        assertEquals(scoped.id(), chat.open(taker.id(), null, trade).id());
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> chat.open(outsider.id(), null, trade)).getStatusCode().value());
    }
}
