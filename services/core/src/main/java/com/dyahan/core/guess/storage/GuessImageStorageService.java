package com.dyahan.core.guess.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Iterator;
import java.util.Locale;
import java.util.UUID;

@Service
public class GuessImageStorageService {
    private static final int MAX_FILE_BYTES = 5 * 1024 * 1024;
    private static final int MAX_IMAGE_DIMENSION = 8_000;
    private static final long MAX_IMAGE_PIXELS = 32_000_000;

    private final S3Client s3Client;
    private final String bucket;
    private final String localDirectory;

    public GuessImageStorageService(
            S3Client s3Client,
            @Value("${guess.images.s3.bucket}") String bucket,
            @Value("${guess.images.local-directory:}") String localDirectory
    ) {
        this.s3Client = s3Client;
        this.bucket = bucket;
        this.localDirectory = localDirectory;
    }

    public String store(byte[] image) {
        String extension = validateImage(image);
        String objectKey = UUID.randomUUID() + "." + extension;
        String contentType = "png".equals(extension) ? "image/png" : "image/jpeg";

        if (!localDirectory.isBlank()) {
            storeLocally(objectKey, image);
        } else {
            s3Client.putObject(
                    PutObjectRequest.builder()
                            .bucket(bucket)
                            .key(objectKey)
                            .contentType(contentType)
                            .build(),
                    RequestBody.fromBytes(image)
            );
        }

        return objectKey;
    }

    private String validateImage(byte[] image) {
        if (image == null || image.length == 0 || image.length > MAX_FILE_BYTES) {
            throw invalidImage();
        }

        String expectedFormat;
        if (isPng(image)) {
            expectedFormat = "png";
        } else if (isJpeg(image)) {
            expectedFormat = "jpeg";
        } else {
            throw invalidImage();
        }

        try (ImageInputStream input = ImageIO.createImageInputStream(
                new ByteArrayInputStream(image)
        )) {
            if (input == null) {
                throw invalidImage();
            }

            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw invalidImage();
            }

            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String actualFormat = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!expectedFormat.equals(actualFormat)) {
                    throw invalidImage();
                }

                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0
                        || height <= 0
                        || width > MAX_IMAGE_DIMENSION
                        || height > MAX_IMAGE_DIMENSION
                        || (long) width * height > MAX_IMAGE_PIXELS
                        || reader.read(0) == null) {
                    throw invalidImage();
                }
            } finally {
                reader.dispose();
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Не удалось прочитать изображение",
                    exception
            );
        }

        return expectedFormat;
    }

    private void storeLocally(String objectKey, byte[] image) {
        Path directory = Path.of(localDirectory).toAbsolutePath().normalize();
        Path target = directory.resolve(objectKey).normalize();
        if (!directory.equals(target.getParent())) {
            throw new IllegalStateException("Недопустимый ключ изображения");
        }

        try {
            Files.createDirectories(directory);
            Files.write(
                    target,
                    image,
                    StandardOpenOption.CREATE_NEW,
                    StandardOpenOption.WRITE
            );
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Не удалось сохранить изображение",
                    exception
            );
        }
    }

    private boolean isPng(byte[] image) {
        return image.length >= 8
                && (image[0] & 0xFF) == 0x89
                && image[1] == 0x50
                && image[2] == 0x4E
                && image[3] == 0x47
                && image[4] == 0x0D
                && image[5] == 0x0A
                && image[6] == 0x1A
                && image[7] == 0x0A;
    }

    private boolean isJpeg(byte[] image) {
        return image.length >= 3
                && (image[0] & 0xFF) == 0xFF
                && (image[1] & 0xFF) == 0xD8
                && (image[2] & 0xFF) == 0xFF;
    }

    private ResponseStatusException invalidImage() {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Загрузите корректное PNG или JPEG изображение размером до 5 МБ"
        );
    }
}
