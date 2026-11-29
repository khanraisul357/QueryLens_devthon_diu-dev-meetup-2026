package com.afrobad.querylens.feature;
import jakarta.validation.Valid;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The only endpoint: re-run a SELECT on real MySQL so the screen can compare results. */
@RestController
@RequestMapping("/api")
public class VerifyController {

    private final VerifyService service;

    public VerifyController(VerifyService service) {
        this.service = service;
    }

    @PostMapping("/verify")
    public VerifyResponse verify(@Valid @RequestBody VerifyRequest request) {
        return service.run(request.sql());
    }
}
