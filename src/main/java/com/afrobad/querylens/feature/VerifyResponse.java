package com.afrobad.querylens.feature;

import java.util.List;

/** Column names and row values exactly as MySQL returned them. */
public record VerifyResponse(List<String> columns, List<List<Object>> rows) {
}
