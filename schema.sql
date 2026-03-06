-- Cloudflare D1 schema for blood-pressure-tracker

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  username_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  pw_salt_b64 TEXT NOT NULL,
  pw_hash_b64 TEXT NOT NULL,
  pw_iter INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash_b64 TEXT PRIMARY KEY,
  username_key TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (username_key) REFERENCES users(username_key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_username_key ON sessions(username_key);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  username_key TEXT NOT NULL,
  datetime TEXT NOT NULL,
  systolic INTEGER NOT NULL,
  diastolic INTEGER NOT NULL,
  pulse INTEGER NOT NULL,
  medication TEXT NOT NULL,
  hours_after REAL,
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (username_key) REFERENCES users(username_key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_records_username_datetime ON records(username_key, datetime);
CREATE INDEX IF NOT EXISTS idx_records_username_created ON records(username_key, created_at);

