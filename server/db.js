// База данных SQLite (файл server/data.db создаётся сам)
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const file = process.env.DB_FILE ?? fileURLToPath(new URL("./data.db", import.meta.url));

export const db = new DatabaseSync(file);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user'   -- 'user' или 'admin'
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS news (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL,
    text        TEXT NOT NULL,
    category    TEXT NOT NULL,
    author_id   INTEGER NOT NULL REFERENCES users(id),
    is_pinned   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    search_text TEXT NOT NULL   -- заголовок и текст в нижнем регистре (для русского поиска)
  );
`);
