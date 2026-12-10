// База данных SQLite (файл server/data.db создаётся сам)
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const file = process.env.DB_FILE ?? fileURLToPath(new URL("./data.db", import.meta.url));

export const db = new DatabaseSync(file);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS departments (
    id        INTEGER PRIMARY KEY,
    name      TEXT NOT NULL,
    parent_id INTEGER REFERENCES departments(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS folders (
    id        INTEGER PRIMARY KEY,
    name      TEXT NOT NULL,
    parent_id INTEGER REFERENCES folders(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS quick_links (
    id    INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    url   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user',  -- 'user', 'editor' или 'admin'
    position      TEXT NOT NULL DEFAULT '',
    phone         TEXT NOT NULL DEFAULT '',
    birthday      TEXT,                          -- ГГГГ-ММ-ДД
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    photo         TEXT                           -- имя файла фото в папке загрузок
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL,
    filename    TEXT NOT NULL,
    stored_name TEXT NOT NULL,   -- имя файла на диске (случайное)
    size        INTEGER NOT NULL,
    folder_id   INTEGER NOT NULL REFERENCES folders(id),
    uploader_id INTEGER NOT NULL REFERENCES users(id),
    uploaded_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS news (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL,
    text        TEXT NOT NULL,
    category    TEXT NOT NULL,
    author_id   INTEGER NOT NULL REFERENCES users(id),
    is_pinned   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    search_text TEXT NOT NULL,  -- заголовок, текст и теги в нижнем регистре (для русского поиска)
    tags        TEXT NOT NULL DEFAULT '[]'
  );
`);

// Для баз, созданных старыми версиями
function addColumn(table, column, definition) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
addColumn("news", "tags", "TEXT NOT NULL DEFAULT '[]'");
addColumn("users", "position", "TEXT NOT NULL DEFAULT ''");
addColumn("users", "phone", "TEXT NOT NULL DEFAULT ''");
addColumn("users", "birthday", "TEXT");
addColumn("users", "photo", "TEXT");
addColumn("users", "department_id", "INTEGER REFERENCES departments(id) ON DELETE SET NULL");
