package com.dyahan.core.guess.api;

import com.dyahan.core.guess.GuessQuestionAdminService;
import com.dyahan.core.user.api.CurrentUserResolver;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

@RestController
@RequestMapping("/api/v1/admin/guess-questions")
public class GuessQuestionAdminController {
    private final GuessQuestionAdminService questionAdminService;
    private final CurrentUserResolver users;

    public GuessQuestionAdminController(GuessQuestionAdminService questionAdminService, CurrentUserResolver users) {
        this.users = users;
        this.questionAdminService = questionAdminService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public GuessQuestionAdminService.AddedQuestion add(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam("image") MultipartFile image,
            @RequestParam("answer") String answer,
            @RequestParam("hint") String hint
    ) throws IOException {
        users.requireUserId(authorization);
        return questionAdminService.add(image.getBytes(), answer, hint);
    }
}
