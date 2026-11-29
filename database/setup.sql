-- QueryLens sandbox database for the "Same result as MySQL" check.
-- Run once as an administrator:  mysql -u root -p < database/setup.sql
-- This resets the sample tables. Keep the data in step with frontend/src/engine/seed.js.

CREATE DATABASE IF NOT EXISTS querylens_sandbox CHARACTER SET utf8mb4;
USE querylens_sandbox;

DROP TABLE IF EXISTS enrollments;
DROP TABLE IF EXISTS students;

CREATE TABLE students (
  id INT PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  dept VARCHAR(10),
  cgpa DECIMAL(3,2),
  age INT
);

CREATE TABLE enrollments (
  id INT PRIMARY KEY,
  student_id INT,
  course VARCHAR(20),
  marks INT
);

INSERT INTO students (id, name, dept, cgpa, age) VALUES
  (1, 'Anika', 'CSE', 3.82, 21),
  (2, 'Babul', 'EEE', 3.10, 23),
  (3, 'Chaity', 'CSE', 3.45, 20),
  (4, 'Dipto', 'BBA', 2.90, 22),
  (5, 'Esha', 'EEE', 3.91, 21),
  (6, 'Farhan', 'CSE', NULL, 19),
  (7, 'Gazi', 'BBA', 3.60, 24);

INSERT INTO enrollments (id, student_id, course, marks) VALUES
  (101, 1, 'DBMS', 88),
  (102, 1, 'Networks', 79),
  (103, 2, 'DBMS', 64),
  (104, 3, 'DBMS', 91),
  (105, 5, 'Networks', 85),
  (106, 4, 'Accounting', 72);

-- The web server logs in as a user that can only read this one database.
-- This is a local-only password. Change it here and in QUERYLENS_DB_PASSWORD if you deploy.
CREATE USER IF NOT EXISTS 'querylens_reader'@'localhost' IDENTIFIED BY 'querylens_local';
CREATE USER IF NOT EXISTS 'querylens_reader'@'127.0.0.1' IDENTIFIED BY 'querylens_local';
GRANT SELECT ON querylens_sandbox.* TO 'querylens_reader'@'localhost';
GRANT SELECT ON querylens_sandbox.* TO 'querylens_reader'@'127.0.0.1';
