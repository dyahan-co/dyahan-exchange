package com.dyahan.core.guess.api;

import com.dyahan.core.guess.GuessQuestionAdminService;
import com.dyahan.core.user.UnauthorizedException;
import com.dyahan.core.user.api.CurrentUserResolver;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;

class GuessQuestionAdminControllerTest {

    @Test
    void rejectsMissingOrInvalidSessionBeforeSavingQuestion() {
        GuessQuestionAdminService service = mock(GuessQuestionAdminService.class);
        CurrentUserResolver users = mock(CurrentUserResolver.class);
        doThrow(new UnauthorizedException()).when(users).requireUserId(null);
        GuessQuestionAdminController controller = new GuessQuestionAdminController(service, users);
        MockMultipartFile image = new MockMultipartFile("image", "cat.png", "image/png", new byte[]{1});

        assertThrows(
                UnauthorizedException.class,
                () -> controller.add(null, image, "кот", "животное")
        );

        verify(service, never()).add(any(byte[].class), eq("кот"), eq("животное"));
    }

    @Test
    void validatesSessionBeforeSavingQuestion() throws Exception {
        GuessQuestionAdminService service = mock(GuessQuestionAdminService.class);
        CurrentUserResolver users = mock(CurrentUserResolver.class);
        GuessQuestionAdminController controller = new GuessQuestionAdminController(service, users);
        MockMultipartFile image = new MockMultipartFile("image", "cat.png", "image/png", new byte[]{1});

        controller.add("Bearer valid-session", image, "кот", "животное");

        verify(users).requireUserId("Bearer valid-session");
        verify(service).add(any(byte[].class), eq("кот"), eq("животное"));
    }
}
