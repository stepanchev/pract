// Документы: папки, загрузка, список, скачивание, удаление
import { createReadStream, createWriteStream, mkdirSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { randomBytes } from "node:crypto";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { requireUser, requireRole } from "./auth.js";
import { HttpError, send, readJson, requireString } from "./http.js";

export const UPLOAD_DIR = process.env.UPLOAD_DIR ?? fileURLToPath(new URL("./uploads/", import.meta.url));
mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_SIZE = 20 * 1024 * 1024; // 20 МБ

// Только безопасные форматы: html и svg не принимаем, чтобы в них не было скриптов
const TYPES = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".zip": "application/zip",
};

const SELECT = `
  SELECT documents.id, title, filename, size, folder_id AS folderId, folders.name AS folder,
         users.name AS uploader, uploaded_at AS uploadedAt
  FROM documents
  JOIN folders ON folders.id = documents.folder_id
  JOIN users ON users.id = documents.uploader_id
`;

function findDocument(id) {
  const row = db.prepare(`${SELECT} WHERE documents.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Документ не найден");
  return row;
}

// ----- Папки -----
function findFolder(id) {
  const row = db.prepare("SELECT id, name, parent_id AS parentId FROM folders WHERE id = ?").get(id);
  if (!row) throw new HttpError(404, "Папка не найдена");
  return row;
}

function existingFolder(value) {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || !db.prepare("SELECT 1 FROM folders WHERE id = ?").get(value)) {
    throw new HttpError(400, "Такой папки нет");
  }
  return value;
}

export function folders(req, res) {
  requireUser(req);
  send(res, 200, db.prepare(`
    SELECT folders.id, folders.name, folders.parent_id AS parentId, COUNT(documents.id) AS count
    FROM folders LEFT JOIN documents ON documents.folder_id = folders.id
    GROUP BY folders.id ORDER BY folders.id
  `).all());
}

export async function createFolder(req, res) {
  requireRole(req, "admin");
  const body = await readJson(req);
  const name = requireString(body.name, "name", 2, 60);
  const parentId = existingFolder(body.parentId);
  const result = db.prepare("INSERT INTO folders (name, parent_id) VALUES (?, ?)").run(name, parentId);
  send(res, 201, findFolder(Number(result.lastInsertRowid)));
}

export async function updateFolder(req, res, url, id) {
  requireRole(req, "admin");
  findFolder(id);
  const body = await readJson(req);

  const name = "name" in body ? requireString(body.name, "name", 2, 60) : undefined;
  let parentId;
  if ("parentId" in body) {
    parentId = existingFolder(body.parentId);
    for (let current = parentId; current; current = findFolder(current).parentId) {
      if (current === id) throw new HttpError(400, "Папку нельзя вложить в саму себя");
    }
  }
  if (name !== undefined) db.prepare("UPDATE folders SET name = ? WHERE id = ?").run(name, id);
  if (parentId !== undefined) db.prepare("UPDATE folders SET parent_id = ? WHERE id = ?").run(parentId, id);
  send(res, 200, findFolder(id));
}

export function removeFolder(req, res, url, id) {
  requireRole(req, "admin");
  findFolder(id);
  if (db.prepare("SELECT 1 FROM folders WHERE parent_id = ?").get(id)) {
    throw new HttpError(409, "В папке есть вложенные папки: сначала удалите или перенесите их");
  }
  if (db.prepare("SELECT 1 FROM documents WHERE folder_id = ?").get(id)) {
    throw new HttpError(409, "В папке есть документы: сначала удалите их");
  }
  db.prepare("DELETE FROM folders WHERE id = ?").run(id);
  send(res, 204);
}

// ----- Документы -----
export function list(req, res, url) {
  requireUser(req);
  const folderId = Number(url.searchParams.get("folder")) || null;
  const search = url.searchParams.get("search")?.trim().toLowerCase();

  // Выбранная папка включает вложенные
  let rows = folderId
    ? db.prepare(`
        WITH RECURSIVE tree(id) AS (
          SELECT id FROM folders WHERE id = ?
          UNION ALL
          SELECT folders.id FROM folders JOIN tree ON folders.parent_id = tree.id
        )
        ${SELECT} WHERE documents.folder_id IN (SELECT id FROM tree)
        ORDER BY uploaded_at DESC, documents.id DESC
      `).all(folderId)
    : db.prepare(`${SELECT} ORDER BY uploaded_at DESC, documents.id DESC`).all();

  if (search) {
    rows = rows.filter((row) => `${row.title} ${row.filename}`.toLowerCase().includes(search));
  }
  send(res, 200, { items: rows.slice(0, 200), total: rows.length });
}

// Файл приходит как есть в теле запроса. Заголовок X-File-Name заставляет браузер
// сделать предварительный запрос, поэтому чужой сайт не сможет отправить файл от вашего имени.
export async function upload(req, res, url) {
  const user = requireRole(req, "editor", "admin");

  if (req.headers["content-type"] !== "application/octet-stream" || !req.headers["x-file-name"]) {
    throw new HttpError(415, "Нужен Content-Type: application/octet-stream и заголовок X-File-Name");
  }
  let filename;
  try {
    filename = basename(decodeURIComponent(req.headers["x-file-name"])).trim();
  } catch {
    throw new HttpError(400, "Некорректное имя файла");
  }
  const extension = extname(filename).toLowerCase();
  if (!filename || filename.length > 150 || !TYPES[extension]) {
    throw new HttpError(400, `Допустимые форматы: ${Object.keys(TYPES).join(", ")}`);
  }

  const folderId = Number(url.searchParams.get("folder"));
  existingFolder(folderId);
  if (!folderId) throw new HttpError(400, "Укажите папку");
  const title = requireString(
    url.searchParams.get("title")?.trim() || filename.slice(0, -extension.length), "title", 1, 150,
  );

  if (Number(req.headers["content-length"]) > MAX_SIZE) throw new HttpError(413, "Файл больше 20 МБ");

  const storedName = randomBytes(16).toString("hex");
  const path = join(UPLOAD_DIR, storedName);
  let size = 0;
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length;
      callback(size > MAX_SIZE ? new HttpError(413, "Файл больше 20 МБ") : null, chunk);
    },
  });

  try {
    await pipeline(req, limiter, createWriteStream(path));
    if (size === 0) throw new HttpError(400, "Файл пустой");
  } catch (error) {
    await rm(path, { force: true });
    throw error instanceof HttpError ? error : new HttpError(400, "Не удалось принять файл");
  }

  const result = db.prepare(`
    INSERT INTO documents (title, filename, stored_name, size, folder_id, uploader_id, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(title, filename, storedName, size, folderId, user.id, new Date().toISOString());
  send(res, 201, findDocument(Number(result.lastInsertRowid)));
}

export async function download(req, res, url, id) {
  requireUser(req);
  const doc = db.prepare("SELECT filename, stored_name, size FROM documents WHERE id = ?").get(id);
  if (!doc) throw new HttpError(404, "Документ не найден");
  const path = join(UPLOAD_DIR, doc.stored_name);
  try {
    await stat(path);
  } catch {
    throw new HttpError(404, "Файл не найден на сервере");
  }

  res.writeHead(200, {
    "Content-Type": TYPES[extname(doc.filename).toLowerCase()] ?? "application/octet-stream",
    "Content-Length": doc.size,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
    "X-Content-Type-Options": "nosniff", // браузер не должен «угадывать» тип и открывать файл как страницу
  });
  await pipeline(createReadStream(path), res);
}

// Удалить может администратор или тот, кто загрузил документ
export async function remove(req, res, url, id) {
  const user = requireRole(req, "editor", "admin");
  const doc = db.prepare("SELECT stored_name, uploader_id FROM documents WHERE id = ?").get(id);
  if (!doc) throw new HttpError(404, "Документ не найден");
  if (user.role !== "admin" && doc.uploader_id !== user.id) throw new HttpError(403, "Недостаточно прав");

  db.prepare("DELETE FROM documents WHERE id = ?").run(id);
  await rm(join(UPLOAD_DIR, doc.stored_name), { force: true });
  send(res, 204);
}
