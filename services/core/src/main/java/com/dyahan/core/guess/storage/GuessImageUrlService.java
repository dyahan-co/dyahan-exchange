package com.dyahan.core.guess.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

import java.time.Duration;
import java.util.Set;

@Service
public class GuessImageUrlService {
    private static final Set<String> BUNDLED_DUEL_IMAGES = Set.of(
            "meme-01-numbers.jpg", "meme-02-vibecoder.jpg", "meme-03-burger-king.jpg",
            "meme-04-forgot.jpg", "meme-05-tabletasus.jpg", "meme-06-think.jpg",
            "meme-07-jobs.jpg", "meme-08-transmission.jpg", "meme-09-smile.jpg",
            "meme-10-smile-cap.jpg"
    );
    private final S3Presigner s3Presigner;
    private final String bucket;
    private final Duration urlDuration;
    private final String localBaseUrl;

    public GuessImageUrlService(
            S3Presigner s3Presigner,
            @Value("${guess.images.s3.bucket}") String bucket,
            @Value("${guess.images.s3.url-duration}") Duration urlDuration,
            @Value("${guess.images.local-base-url:}") String localBaseUrl
    ) {
        if (bucket == null || bucket.isBlank()) {
            throw new IllegalArgumentException("Не задан bucket для изображений");
        }
        if (urlDuration == null || urlDuration.isZero() || urlDuration.isNegative()) {
            throw new IllegalArgumentException(
                    "Срок действия ссылки на изображение должен быть положительным"
            );
        }

        this.s3Presigner = s3Presigner;
        this.bucket = bucket;
        this.urlDuration = urlDuration;
        this.localBaseUrl = localBaseUrl;
    }

    public String createPresignedGetUrl(String objectKey) {
        if (objectKey == null || objectKey.isBlank()) {
            throw new IllegalArgumentException("Не задан ключ изображения");
        }

        if (BUNDLED_DUEL_IMAGES.contains(objectKey)) {
            return "/duel-images/" + objectKey;
        }

        if (!localBaseUrl.isBlank()) {
            if (!objectKey.matches("(?i)[a-zA-Z0-9_-]+\\.(svg|png|jpe?g)")) {
                throw new IllegalArgumentException("Недопустимый ключ локального изображения");
            }
            return localBaseUrl + "/" + objectKey;
        }

        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                .bucket(bucket)
                .key(objectKey)
                .build();

        GetObjectPresignRequest presignRequest =
                GetObjectPresignRequest.builder()
                        .signatureDuration(urlDuration)
                        .getObjectRequest(getObjectRequest)
                        .build();

        return s3Presigner.presignGetObject(presignRequest)
                .url()
                .toExternalForm();
    }
}
