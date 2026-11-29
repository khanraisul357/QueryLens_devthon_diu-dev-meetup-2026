package com.afrobad.querylens.feature;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Turns failures into short messages. Stack traces and server details stay in the log. */
@RestControllerAdvice
public class ApiErrorHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiErrorHandler.class);

    public record ApiError(String message) {
    }

    @ExceptionHandler(RejectedSqlException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError rejected(RejectedSqlException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalid(MethodArgumentNotValidException e) {
        return new ApiError(e.getBindingResult().getAllErrors().get(0).getDefaultMessage());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError unreadable() {
        return new ApiError("The request body must be JSON with an \"sql\" field.");
    }

    @ExceptionHandler(CannotGetJdbcConnectionException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public ApiError noDatabase(CannotGetJdbcConnectionException e) {
        log.warn("Cannot reach MySQL: {}", e.getMostSpecificCause().getMessage());
        return new ApiError("MySQL is not reachable.");
    }

    @ExceptionHandler(DataAccessException.class)
    @ResponseStatus(HttpStatus.UNPROCESSABLE_ENTITY)
    public ApiError queryFailed(DataAccessException e) {
        log.info("MySQL refused a query: {}", e.getMostSpecificCause().getMessage());
        return new ApiError("MySQL reported an error or the query took too long.");
    }
}
