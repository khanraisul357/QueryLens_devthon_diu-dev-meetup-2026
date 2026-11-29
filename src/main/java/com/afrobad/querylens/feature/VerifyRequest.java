package com.afrobad.querylens.feature;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The SELECT a learner just visualized. The limit matches the editor's limit. */
public record VerifyRequest(
        @NotBlank(message = "There is no SQL to check.")
        @Size(max = 5000, message = "The SQL is longer than 5,000 characters.")
        String sql) {
}
