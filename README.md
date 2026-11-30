# QueryLens — See What Your SQL Does

**Understand SQL. Don't just memorize it.**

QueryLens is a one-screen tool for SQL learners. Write a query, press **Space**, and watch how it runs step by step: which rows are filtered out and why, how groups form, how tables join and how each table changes.

Everything runs **in your browser**. No database installation, account or external database connection is needed.

> Built solo for **DIU Dev Meetup 2026**, Theme 7: **Smallest Possible Product** (one feature, one screen).

## Quick start

You need [Node.js](https://nodejs.org) **22.12 or newer** (or 24) and [Git](https://git-scm.com).

```bash
git clone https://github.com/YOUR_USERNAME/QueryLens.git
cd QueryLens/frontend
npm install
npm run dev
```

Open **http://localhost:5173**.
Vercel: ****

## How to use

1. Choose a **Database**: MySQL, PostgreSQL, SQL Server or SQLite.
2. Choose a **Mode** to load a ready-made example, or write your own SQL.
3. Press **Ctrl + Enter** to visualize.
4. Press **Space** to move through the steps.
5. Open the bottom tabs: **All table versions**, **Execution tree** or **Flow chart**.

| Key | Action |
| --- | --- |
| `Ctrl` + `Enter` | Visualize the query |
| `Space` | Next step (never triggers while you are typing) |
| `←` / `→` | Previous / next step |
| `Home` / `End` | First / last step |
| `Esc` | Back to the editor |

**Try this query:**

```sql
SELECT dept, COUNT(*) AS total, AVG(cgpa) AS avg_cgpa
FROM students
WHERE age >= 20
GROUP BY dept
HAVING COUNT(*) >= 2
ORDER BY avg_cgpa DESC;
```

Each run starts from fresh sample data:

- `students (id, name, dept, cgpa, age)`
- `enrollments (id, student_id, course, marks)`

## The problem

Beginners see a query and its final result, but not what happens in between:

- Why did `WHERE` remove this row?
- How does `GROUP BY` build groups, and how is `HAVING` different from `WHERE`?
- How does a `JOIN` match rows?
- When are `ORDER BY` and `LIMIT` applied?

## The solution

**One primary feature: step-by-step visual SQL execution.** Menus, tables, the execution tree and the flow chart all support that single feature on one screen.

- SQL editor that highlights the clause being executed
- Order-of-execution list
- Plain-language explanation of every step
- Per-row reasons for why a row stays or is removed (✓ / ✕)
- Every table version, an execution tree and a flow chart
- Modes: SELECT pipeline, JOIN, Subquery, DDL and DML, TCL, DCL, Common mistake

## Supported SQL

| Area | Statements |
| --- | --- |
| Queries | `SELECT`, `DISTINCT`, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY`, subqueries |
| Joins | `INNER`, `LEFT`, `RIGHT`, `CROSS`, and `FULL` where the selected database has it |
| Aggregates | `COUNT`, `SUM`, `AVG`, `MIN`, `MAX` |
| Row limits | `LIMIT`, `OFFSET`, `TOP`, `FETCH` (depends on the database) |
| DDL | `CREATE TABLE`, `ALTER TABLE` add/drop column, `DROP`, `TRUNCATE` (not SQLite) |
| DML | `INSERT`, `UPDATE`, `DELETE` |
| DCL | `GRANT`, `REVOKE` (not SQLite) |
| TCL | `BEGIN` / `START TRANSACTION`, `SAVEPOINT` (SQL Server: `BEGIN TRAN` / `SAVE TRAN`), `ROLLBACK`, `COMMIT` |

**Not supported:** `UNION`, views, indexes, foreign keys, window functions, subqueries in `FROM`, and other functions.

**Limits:** 5,000 characters per script, 250 steps, 200 joined rows.

### Database differences that are simulated

| Behaviour | MySQL | PostgreSQL | SQL Server | SQLite |
| --- | --- | --- | --- | --- |
| Row limit | `LIMIT` | `LIMIT`, `FETCH` | `TOP`, `OFFSET FETCH` | `LIMIT` |
| `NULL` in ascending order | First | Last | First | First |
| `7 / 2` | 3.5 | 3 | 3 | 3 |
| Text `=` ignores case | Yes | No | Yes | No |
| `CREATE TABLE` commits an open transaction | Yes | No | No | No |

These databases are **simulated** for learning. QueryLens shows the *logical* order of execution, not a real optimizer's physical plan.

## Architecture

```text
                      Browser (React)

  SQL editor ──► Lexer ──► Parser ──► Executor ──► List of steps
                                         ▲               │
                                    Sample data          ▼
                                    + dialect      Player (Space, ← →)
                                        rules            │
                                                         ▼
                              Tables · Table versions · Tree · Flow chart
```

1. The **lexer** splits SQL into tokens.
2. The **parser** turns tokens into a structured statement and reports errors.
3. The **executor** runs it on in-memory tables and records a snapshot at each step.
4. The **UI** only displays those snapshots, so moving forward and backward is instant.

## Project structure

```text
QueryLens/
├── frontend/                  The application
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── src/
│   │   ├── main.jsx
│   │   ├── App.jsx            Single screen layout
│   │   ├── components/        Header, SqlPanel, Stage, DataTable, Dock,
│   │   │                      ExecutionTree, FlowChart, StepControls, ...
│   │   ├── engine/            In-browser SQL engine
│   │   │   ├── lexer.js
│   │   │   ├── parser.js
│   │   │   ├── expression.js
│   │   │   ├── query.js       SELECT execution
│   │   │   ├── statements.js  DDL, DML, DCL, TCL
│   │   │   ├── dialects.js    Database differences
│   │   │   ├── seed.js        Sample data
│   │   │   ├── view.js
│   │   │   ├── errors.js
│   │   │   └── index.js       Entry point
│   │   ├── hooks/             Playback, keyboard, animation
│   │   ├── data/modes.js      Mode menu examples
│   │   ├── utils/             Highlighting, tree layout, storage
│   │   └── styles/app.css
│   └── test/                  Vitest tests
└── backend/                   Optional Spring Boot server (not needed to run)
```

## Configuration

**No configuration, environment variables, API keys or passwords are required.**

The browser saves your last query and selected database in `localStorage`, on your device only.

<details>
<summary><b>Optional:</b> compare results with a local MySQL server</summary>

In MySQL mode, a single `SELECT` can also be compared with a real MySQL server through the Spring Boot backend. Without it, the app shows "MySQL check unavailable" and all visualization steps still work.

You need JDK 17+, MySQL and Spring Tool Suite (or Maven).

1. Create the sample database and a user that can only read it.
2. Set these environment variables in your run configuration. Use your own values and never commit real passwords.

   ```properties
   QUERYLENS_DB_URL=jdbc:mysql://localhost:3306/querylens_sandbox
   QUERYLENS_DB_USER=querylens_reader
   QUERYLENS_DB_PASSWORD=your_password_here
   ```

3. In STS, run `QueryLensApplication` as a **Spring Boot App** (port 8080).
4. Start the frontend as shown in Quick start.

</details>

## Build and test

Run these inside `frontend/`:

| Command | Purpose |
| --- | --- |
| `npm test` | Run the tests |
| `npm run build` | Create the production build in `dist/` |
| `npm run build:spring` | Optional: copy the build into the Spring Boot `static` folder |

Test result: **101 passed, 25 skipped**. The skipped tests compare results with MySQL and need the optional server.

## Troubleshooting

| Problem | Solution |
| --- | --- |
| `npm` is not recognized | Install Node.js, then reopen the terminal |
| Unsupported engine, or Vite does not start | Check `node -v`; use 22.12+ or 24 |
| `package.json` not found | Run the commands inside the `frontend` folder |
| Port 5173 is busy | Open the address printed in the terminal |
| Errors after copying `node_modules` from another computer | Delete `node_modules` and run `npm ci` |

## Design and technical decisions

| Decision | Reason |
| --- | --- |
| One screen, one feature | Learners keep the query, the steps and the data in view together |
| Own SQL engine in the browser | Intermediate rows must be visible, and setup stays at two commands |
| Record steps before showing them | Moving back and forth is predictable and easy to test |
| Space to advance | Learners control the pace |
| Small sample tables | Every row can be followed by eye |
| Symbols as well as colour | Kept and removed rows are clear without relying on colour |
| Plain CSS | Few dependencies and a small app |

**Accessibility and usability:** keyboard control, screen-reader announcements, light and dark themes, reduced-motion support, a phone layout, and clear messages for invalid or unsupported SQL.

## Challenges and iteration

- **Database differences:** the same query can behave differently, so dialect rules are kept in one place. Sample queries were compared with real MySQL, PostgreSQL and SQLite; SQL Server behaviour has not been compared with a real server.
- **Small but real mismatches:** for example, MySQL treats `'a' || 'b'` as a condition, not text joining. The engine was corrected to follow it.
- **Iteration:** the first version focused on MySQL. Later versions added four databases, the Mode menu, tabs for table versions, execution tree and flow chart, a top-to-bottom tree, and step buttons inside those tabs.

## Third-party code, assets and acknowledgments

| Resource | Use | License |
| --- | --- | --- |
| [React and React DOM](https://react.dev) | User interface | MIT |
| [Vite](https://vite.dev) | Development server and build | MIT |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | React support for Vite | MIT |
| [Vitest](https://vitest.dev) | Testing | MIT |
| [Atkinson Hyperlegible](https://fonts.google.com/specimen/Atkinson+Hyperlegible) | Body font | SIL OFL 1.1 |
| [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) | Heading font | SIL OFL 1.1 |
| [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) | Code font | SIL OFL 1.1 |
| [Spring Boot](https://spring.io/projects/spring-boot) | Optional backend | Apache 2.0 |
| [MySQL Connector/J](https://github.com/mysql/mysql-connector-j) | Optional backend database driver | GPL 2.0 with Universal FOSS Exception |

- **Design inspiration:** existing SQL query visualizers and query-plan diagrams, including ByteByteGo's SQL Query Visualizer.
- **AI assistance:** Claude (Anthropic) was used to help design, write and test the code and documentation.

All product and database names belong to their respective owners. QueryLens is not affiliated with them.

## Developer

**Md. Raisul Islam Khan**
Software Engineering undergraduate, Daffodil International University
GitHub: [YOUR_USERNAME](https://github.com/YOUR_USERNAME)

## License

License not yet specified.

---

**QueryLens — one feature, one screen, a clearer way to understand SQL.**
