package com.afrobad.querylens.feature;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * Allows exactly one plain SELECT. This is the second line of defence:
 * the database user itself only has SELECT on the sandbox database.
 */
@Component
public class SelectGuard {

    private static final Set<String> FORBIDDEN = Set.of(
            "into", "outfile", "dumpfile", "update", "share", "sleep", "benchmark",
            "load_file", "get_lock", "release_lock",
            "information_schema", "performance_schema", "mysql", "sys");

    private static final Pattern WORD = Pattern.compile("[a-z_][a-z0-9_]*");

    /** @return the statement without a trailing semicolon */
    public String requireSingleSelect(String sql) {
        String code = codeOnly(sql).toLowerCase(Locale.ROOT).strip();
        if (code.endsWith(";")) {
            code = code.substring(0, code.length() - 1).strip();
        }
        if (code.contains(";")) {
            throw new RejectedSqlException("Only one statement can be checked at a time.");
        }
        if (!code.matches("(?s)select\\b.*")) {
            throw new RejectedSqlException("Only SELECT statements are checked.");
        }
        Matcher words = WORD.matcher(code);
        while (words.find()) {
            if (FORBIDDEN.contains(words.group())) {
                throw new RejectedSqlException("\"" + words.group() + "\" is not allowed in the check.");
            }
        }
        return sql.strip();
    }

    /**
     * Blanks out text literals and comments, so a word or semicolon inside them is ignored.
     * Backtick-quoted names are kept, so they are still inspected.
     */
    private String codeOnly(String sql) {
        StringBuilder code = new StringBuilder(sql.length());
        int i = 0;
        while (i < sql.length()) {
            char c = sql.charAt(i);
            if (c == '\'' || c == '"') {
                i = skipLiteral(sql, i);
                code.append(' ');
            } else if (startsLineComment(sql, i)) {
                int end = sql.indexOf('\n', i);
                i = end < 0 ? sql.length() : end;
                code.append(' ');
            } else if (sql.startsWith("/*", i)) {
                // MySQL executes the text inside /*! ... */, so it is never treated as a comment.
                if (sql.startsWith("/*!", i) || sql.startsWith("/*+", i)) {
                    throw new RejectedSqlException("Executable comments are not allowed.");
                }
                int end = sql.indexOf("*/", i + 2);
                if (end < 0) {
                    throw new RejectedSqlException("A comment is not closed.");
                }
                i = end + 2;
                code.append(' ');
            } else {
                code.append(c == '`' ? ' ' : c);
                i++;
            }
        }
        return code.toString();
    }

    /** MySQL treats "--" as a comment only when whitespace follows it. */
    private boolean startsLineComment(String sql, int i) {
        if (sql.charAt(i) == '#') {
            return true;
        }
        return sql.startsWith("--", i)
                && (i + 2 == sql.length() || Character.isWhitespace(sql.charAt(i + 2)));
    }

    private int skipLiteral(String sql, int start) {
        char quote = sql.charAt(start);
        for (int i = start + 1; i < sql.length(); i++) {
            char c = sql.charAt(i);
            if (c == '\\') {
                i++;
            } else if (c == quote) {
                if (i + 1 < sql.length() && sql.charAt(i + 1) == quote) {
                    i++;
                } else {
                    return i + 1;
                }
            }
        }
        throw new RejectedSqlException("A text value is missing its closing quote.");
    }
}
