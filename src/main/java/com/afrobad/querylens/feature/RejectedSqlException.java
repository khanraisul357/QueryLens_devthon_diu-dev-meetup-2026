package com.afrobad.querylens.feature;

/** Thrown when SQL is not something this server is willing to run. */
public class RejectedSqlException extends RuntimeException {

    public RejectedSqlException(String message) {
        super(message);
    }
}
