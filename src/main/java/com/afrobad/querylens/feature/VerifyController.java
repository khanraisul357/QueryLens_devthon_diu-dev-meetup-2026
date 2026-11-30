package com.afrobad.querylens.feature;

import java.util.Map;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api")
public class VerifyController {

    private final ObjectProvider<VerifyService> verifyServiceProvider;

    public VerifyController(ObjectProvider<VerifyService> verifyServiceProvider) {
        this.verifyServiceProvider = verifyServiceProvider;
    }

    @PostMapping("/verify")
    public ResponseEntity<?> verify(@Valid @RequestBody VerifyRequest request) {
        VerifyService verifyService = verifyServiceProvider.getIfAvailable();
        if (verifyService == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "MySQL check unavailable"));
        }
        return ResponseEntity.ok(verifyService.run(request.sql()));
    }
}