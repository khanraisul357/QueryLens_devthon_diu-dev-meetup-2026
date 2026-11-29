package com.afrobad.querylens.feature;

import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

import javax.sql.DataSource;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Runs a guarded SELECT with a time limit and a row limit. */
@Service
@ConditionalOnBean(DataSource.class)
public class VerifyService {

    static final int MAX_ROWS = 200;
    private static final int TIMEOUT_SECONDS = 2;

    private final SelectGuard guard;
    private final JdbcTemplate jdbc;

    public VerifyService(SelectGuard guard, DataSource dataSource) {
        this.guard = guard;
        this.jdbc = new JdbcTemplate(dataSource);
        this.jdbc.setQueryTimeout(TIMEOUT_SECONDS);
        // One extra row reveals that the result was larger than the limit.
        this.jdbc.setMaxRows(MAX_ROWS + 1);
    }

    public VerifyResponse run(String sql) {
        String select = guard.requireSingleSelect(sql);
        return jdbc.query(select, this::read);
    }

    private VerifyResponse read(ResultSet result) throws SQLException {
        ResultSetMetaData meta = result.getMetaData();
        List<String> columns = new ArrayList<>();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
            columns.add(meta.getColumnLabel(i));
        }
        List<List<Object>> rows = new ArrayList<>();
        while (result.next()) {
            if (rows.size() == MAX_ROWS) {
                throw new RejectedSqlException("The result has more than " + MAX_ROWS + " rows.");
            }
            List<Object> row = new ArrayList<>();
            for (int i = 1; i <= meta.getColumnCount(); i++) {
                Object value = result.getObject(i);
                boolean jsonReady = value == null || value instanceof Number || value instanceof Boolean;
                row.add(jsonReady ? value : result.getString(i));
            }
            rows.add(row);
        }
        return new VerifyResponse(columns, rows);
    }
}
