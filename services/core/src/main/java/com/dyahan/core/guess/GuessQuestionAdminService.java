package com.dyahan.core.guess;

import com.dyahan.core.guess.storage.GuessImageStorageService;
import com.dyahan.core.guess.storage.GuessImageUrlService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class GuessQuestionAdminService {
    private static final int MAX_FIELD_CODE_POINTS = 240;

    private final GuessQuestionRepository questionRepository;
    private final GuessAnswerRulesRegistry rulesRegistry;
    private final GuessImageStorageService imageStorageService;
    private final GuessImageUrlService imageUrlService;

    public GuessQuestionAdminService(
            GuessQuestionRepository questionRepository,
            GuessAnswerRulesRegistry rulesRegistry,
            GuessImageStorageService imageStorageService,
            GuessImageUrlService imageUrlService
    ) {
        this.questionRepository = questionRepository;
        this.rulesRegistry = rulesRegistry;
        this.imageStorageService = imageStorageService;
        this.imageUrlService = imageUrlService;
    }

    @Transactional
    public AddedQuestion add(byte[] image, String rawAnswer, String rawHint) {
        String answer = normalizeAnswer(rawAnswer);
        String hint = trimAndValidate(rawHint, "Подсказка");
        String imageObjectKey = imageStorageService.store(image);
        GuessQuestion question = new GuessQuestion(
                UUID.randomUUID(),
                imageObjectKey,
                answer,
                hint,
                GuessAnswerNormalizer.RULES_VERSION
        );
        question.deactivateForGuessGame();
        questionRepository.saveAndFlush(question);

        return new AddedQuestion(
                question.getId(),
                question.getImageObjectKey(),
                imageUrlService.createPresignedGetUrl(question.getImageObjectKey()),
                question.getAnswerNormalized(),
                question.getHint()
        );
    }

    private String normalizeAnswer(String rawAnswer) {
        String answer = trimAndValidate(rawAnswer, "Ответ");
        return rulesRegistry.require(GuessAnswerNormalizer.RULES_VERSION).normalize(answer);
    }

    private String trimAndValidate(String value, String fieldName) {
        String trimmed = value == null ? "" : value.strip();
        if (trimmed.isEmpty()
                || trimmed.codePointCount(0, trimmed.length()) > MAX_FIELD_CODE_POINTS) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    fieldName + " должен содержать от 1 до 240 символов"
            );
        }

        return trimmed;
    }

    public record AddedQuestion(
            UUID id,
            String imageObjectKey,
            String imageUrl,
            String answerNormalized,
            String hint
    ) {
    }
}
