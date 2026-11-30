# QueryLens — See What Your SQL Does

**Understand SQL. Don't just memorize it.**

QueryLens is a one-screen tool for SQL learners. Write a query, press **Space**, and watch how it runs step by step: which rows are filtered out and why, how groups form, how tables join and how each table changes.

SQL is executed and visualized **in your browser**, so you can try QueryLens without installing a database. A **Spring Boot** backend can also compare MySQL `SELECT` results with a local MySQL server.

> Built solo for **DIU Dev Meetup 2026**, Theme 7: **Smallest Possible Product** (one feature, one screen).

## Quick start

### Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| [Git](https://git-scm.com) | Any recent | Cloning the project |
| [Node.js](https://nodejs.org) | 22.12+ or 24 | Frontend |
| [JDK](https://adoptium.net) | 17+ | Backend |
| [MySQL](https://dev.mysql.com/downloads/) | 8+ | Backend result check |
| [Spring Tool Suite](https://spring.io/tools) or [VS Code](https://code.visualstudio.com) | Any recent | Running the backend |

> **Just want to try it?** Do steps 1 and 4 only. Java and MySQL are not needed for the visualization.

### 1. Clone the project

```bash
git clone https://github.com/YOUR_USERNAME/QueryLens.git
cd QueryLens
```

### 2. Create the sample database

Run this once in the project root, and enter your MySQL administrator password:

```bash
mysql -u root -p -e "source database/setup.sql"
```

You can also open `database/setup.sql` in MySQL Workbench and run it. It creates the `querylens_sandbox` database, resets its two sample tables and adds a read-only user for local use.

### 3. Run the Spring Boot backend

Choose **one** option.

**Spring Tool Suite (STS)**

1. **File → Import → Maven → Existing Maven Projects**.
2. Select the `backend` folder and click **Finish**.
3. Wait for Maven to download the dependencies.
4. Right-click `QueryLensApplication.java` → **Run As → Spring Boot App**.

**VS Code**

1. Install **Extension Pack for Java** and **Spring Boot Extension Pack**.
2. Open the `backend` folder and wait for the Java project to load.
3. Open `QueryLensApplication.java` and click **Run**.

**Terminal** (requires [Maven](https://maven.apache.org))

```bash
cd backend
mvn spring-boot:run
```

The backend runs at **http://localhost:8080**. Keep it running.

### 4. Run the React frontend

Open a new terminal in the project root (the VS Code terminal works too):

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**. 

To check the backend connection, choose **MySQL**, run the **SELECT** mode and go to the last step.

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

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React, JavaScript, HTML, CSS |
| Frontend tooling | Vite, npm, Vitest |
| SQL visualization | Custom JavaScript engine (lexer, parser, executor) |
| Backend | Java, Spring Boot (Web, JDBC, Validation) |
| Database | MySQL (result check) |
| Project setup and build | Spring Initializr, Maven |
| IDE | Spring Tool Suite (STS); VS Code also works |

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
 SQL editor ──► Lexer ──► Parser ──► Executor ──► Recorded steps
                                        ▲               │
                                  Sample data           ▼
                                  + dialect      Player (Space, ← →)
                                    rules               │
                                                        ▼
                              Tables · Table versions · Tree · Flow chart
                                        │
                                        │  MySQL SELECT: POST /api/verify
                                        ▼
 Spring Boot (port 8080)  ──►  Query safety check  ──►  MySQL (read-only)
```

1. The **lexer** splits SQL into tokens.
2. The **parser** turns tokens into a structured statement and reports errors.
3. The **executor** runs it on in-memory tables and records a snapshot at each step.
4. The **UI** displays those snapshots, so moving forward and backward is instant.
5. In MySQL mode, the **backend** runs a single `SELECT` on the sample database, and the app compares the two results.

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
├── backend/                   Spring Boot server (Maven)
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/afrobad/querylens/
│       │   ├── QueryLensApplication.java
│       │   └── feature/
│       │       ├── VerifyController.java    /api/verify endpoint
│       │       ├── VerifyService.java       Runs the query
│       │       ├── SelectGuard.java         Allows safe SELECT only
│       │       ├── VerifyRequest.java
│       │       ├── VerifyResponse.java
│       │       ├── ApiErrorHandler.java
│       │       └── RejectedSqlException.java
│       └── resources/
│           ├── application.properties
│           └── static/        Built frontend (optional)
└── database/
    └── setup.sql              Sample tables and read-only user
```

## Configuration

The frontend needs **no environment variables or API keys**. It saves your last query and selected database in the browser's `localStorage`.

The backend reads these environment variables. Set them only if your MySQL setup differs from the local defaults in `application.properties`:

```properties
QUERYLENS_DB_URL=jdbc:mysql://localhost:3306/querylens_sandbox
QUERYLENS_DB_USER=querylens_reader
QUERYLENS_DB_PASSWORD=your_password_here
```

- **STS:** Run Configurations → your app → **Environment** tab.
- **VS Code:** add them under `env` in `.vscode/launch.json`.
- Never commit real passwords.

If the backend or MySQL is not running, the app shows "MySQL check unavailable" and all visualization steps still work.

## Build and test

Frontend commands, run inside `frontend/`:

| Command | Purpose |
| --- | --- |
| `npm test` | Run the tests |
| `npm run build` | Create the production build in `dist/` |
| `npm run build:spring` | Build into the Spring Boot `static` folder, so port 8080 serves the whole app |

Test result: **101 passed, 25 skipped**. The skipped tests compare results with MySQL and need the running backend. Backend tests, if included, run with `mvn test` inside `backend/`.

## Troubleshooting

| Problem | Solution |
| --- | --- |
| `npm` is not recognized | Install Node.js, then reopen the terminal |
| Unsupported engine, or Vite does not start | Check `node -v`; use 22.12+ or 24 |
| `package.json` not found | Run the commands inside the `frontend` folder |
| "MySQL check unavailable" | Check that MySQL and the backend are running, and that `setup.sql` was run |
| `mysql` is not recognized | Use MySQL Workbench, or add MySQL's `bin` folder to `PATH` |
| Port 8080 is busy | Stop the other program using it |
| Port 5173 is busy | Open the address printed in the terminal |
| Errors after copying `node_modules` from another computer | Delete `node_modules` and run `npm ci` |

## Design and technical decisions

| Decision | Reason |
| --- | --- |
| One screen, one feature | Learners keep the query, the steps and the data in view together |
| Own SQL engine in the browser | Intermediate rows must be visible, and the visualizer is easy to try |
| Spring Boot with a read-only MySQL user | Checks `SELECT` results without letting the app change data |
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
| [Spring Boot](https://spring.io/projects/spring-boot) | Backend | Apache 2.0 |
| [MySQL Connector/J](https://github.com/mysql/mysql-connector-j) | MySQL database driver | GPL 2.0 with Universal FOSS Exception |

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
