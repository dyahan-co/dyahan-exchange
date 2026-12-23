package com.dyahan.core.guess.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Path;

@Configuration
public class GuessImageResourceConfiguration implements WebMvcConfigurer {
    private final String localDirectory;

    public GuessImageResourceConfiguration(
            @Value("${guess.images.local-directory:}") String localDirectory
    ) {
        this.localDirectory = localDirectory;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        if (localDirectory.isBlank()) {
            return;
        }

        String localLocation = Path.of(localDirectory)
                .toAbsolutePath()
                .normalize()
                .toUri()
                .toString();
        if (!localLocation.endsWith("/")) {
            localLocation += "/";
        }

        registry.addResourceHandler("/guess-images/**")
                .addResourceLocations(localLocation, "classpath:/static/guess-images/");
    }
}
