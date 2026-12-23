package com.dyahan.core.guess.api;

import com.dyahan.core.guess.GuessQuestionAdminService;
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

    public GuessQuestionAdminController(GuessQuestionAdminService questionAdminService) {
        this.questionAdminService = questionAdminService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public GuessQuestionAdminService.AddedQuestion add(
            @RequestParam("image") MultipartFile image,
            @RequestParam("answer") String answer,
            @RequestParam("hint") String hint
    ) throws IOException {
        return questionAdminService.add(image.getBytes(), answer, hint);
    }
}
