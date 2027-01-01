CREATE DATABASE IF NOT EXISTS querra_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE querra_db;

-- 1. Regular user accounts (Signup / Login / Profile)
CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('active', 'blocked') NOT NULL DEFAULT 'active',
  queries_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Admin accounts (/admin/login)
CREATE TABLE IF NOT EXISTS admins (
  admin_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  username VARCHAR(30) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Logical databases created by each user (e.g., "college")
CREATE TABLE IF NOT EXISTS user_databases (
  db_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  db_name VARCHAR(100) NOT NULL,
  description VARCHAR(255) DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_user_db (user_id, db_name),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 4. Sheets/tables (Excel upload, paste, or manual creation + CRUD)
-- Physical tables are created per user by routes/tables.py in querra_user_<username>;
-- each has a generated _querra_id plus user-defined columns, so they are not listed here.
CREATE TABLE IF NOT EXISTS user_tables (
  table_id INT AUTO_INCREMENT PRIMARY KEY,
  db_id INT NOT NULL,
  user_id INT NOT NULL,
  table_name VARCHAR(100) NOT NULL,
  mysql_table_name VARCHAR(120) NOT NULL UNIQUE,
  source_type ENUM('upload', 'paste', 'manual') NOT NULL DEFAULT 'upload',
  row_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_db_table (db_id, table_name),
  FOREIGN KEY (db_id) REFERENCES user_databases(db_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 5. Verified column definitions for each saved table
CREATE TABLE IF NOT EXISTS table_columns (
  column_id INT AUTO_INCREMENT PRIMARY KEY,
  table_id INT NOT NULL,
  column_name VARCHAR(100) NOT NULL,
  data_type VARCHAR(50) NOT NULL,
  is_nullable TINYINT(1) NOT NULL DEFAULT 1,
  column_order INT NOT NULL DEFAULT 0,
  FOREIGN KEY (table_id) REFERENCES user_tables(table_id) ON DELETE CASCADE
);

-- 6. User feedback (1-5 star ratings, pending until admin approves)
CREATE TABLE IF NOT EXISTS feedback (
  feedback_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  rating TINYINT NOT NULL,
  comment TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  show_on_landing TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (rating >= 1 AND rating <= 5),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 7. Query execution & AI prompt history (Direct AI, SQL-only, and saved MySQL tables)
CREATE TABLE IF NOT EXISTS query_history (
  history_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  table_id INT NULL,
  target_name VARCHAR(120) NOT NULL DEFAULT '',
  mode ENUM('direct_ai', 'mysql', 'sql_only') NOT NULL DEFAULT 'direct_ai',
  prompt_text TEXT NOT NULL,
  generated_sql TEXT NULL,
  row_count INT NOT NULL DEFAULT 0,
  execution_ms INT NOT NULL DEFAULT 0,
  status ENUM('success', 'error') NOT NULL DEFAULT 'success',
  error_message TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_query_history_user_created (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (table_id) REFERENCES user_tables(table_id) ON DELETE SET NULL
);