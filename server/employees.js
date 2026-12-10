// Сотрудники: список, карточка, редактирование профиля, отделы
import { db } from "./db.js";
import { requireUser, requireRole, hashPassword } from "./auth.js";
import { HttpError, send, readJson, requireString } from "./http.js";
import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { UPLOAD_DIR } from "./documents.js";

const SELECT = `
  SELECT users.id, users.name, users.email, users.role, users.position, users.phone,
         users.birthday, users.department_id AS departmentId, departments.name AS department,
         users.photo AS photo
  FROM users LEFT JOIN departments ON departments.id = users.department_id
`;

// Имя файла фото наружу не отдаём: только ссылку (версия в адресе сбрасывает кэш браузера)
function publicRow({ photo, ...row }) {
  return { ...row, photoUrl: photo ? `/api/employees/${row.id}/photo?v=${photo.slice(7, 15)}` : null };
}

function find(id) {
  const row = db.prepare(`${SELECT} WHERE users.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Сотрудник не найден");
  return publicRow(row);
}

// Поиск делаем в JavaScript: SQLite не умеет менять регистр кириллицы, а сотрудников немного
export function list(req, res, url) {
  requireUser(req);
  const departmentId = Number(url.searchParams.get("department")) || null;
  const search = url.searchParams.get("search")?.trim().toLowerCase();

  // Выбранный отдел включает все вложенные
  let rows = departmentId
    ? db.prepare(`
        WITH RECURSIVE tree(id) AS (
          SELECT id FROM departments WHERE id = ?
          UNION ALL
          SELECT departments.id FROM departments JOIN tree ON departments.parent_id = tree.id
        )
        ${SELECT} WHERE users.department_id IN (SELECT id FROM tree)
      `).all(departmentId)
    : db.prepare(SELECT).all();

  if (search) {
    rows = rows.filter((row) =>
      [row.name, row.position, row.department, row.email].join(" ").toLowerCase().includes(search));
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, "ru"));
  send(res, 200, { items: rows.map(publicRow), total: rows.length });
}

export function getOne(req, res, url, id) {
  requireUser(req);
  send(res, 200, find(id));
}

export function departments(req, res) {
  requireUser(req);
  send(res, 200, db.prepare(`
    SELECT departments.id, departments.name, departments.parent_id AS parentId, COUNT(users.id) AS count
    FROM departments LEFT JOIN users ON users.department_id = departments.id
    GROUP BY departments.id ORDER BY departments.id
  `).all());
}

function validBirthday(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
    && date.getUTCFullYear() >= 1900 && date <= new Date();
}

function existingDepartment(value) {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || !db.prepare("SELECT 1 FROM departments WHERE id = ?").get(value)) {
    throw new HttpError(400, "Такого отдела нет");
  }
  return value;
}

// Поля профиля из запроса -> столбцы таблицы. Отдел и роль может задавать только администратор.
function readProfile(body, admin) {
  const changes = {};
  if ("name" in body) changes.name = requireString(body.name, "name", 2, 60);
  if ("position" in body) {
    changes.position = typeof body.position === "string" ? body.position.trim() : "";
    if (changes.position.length > 100) throw new HttpError(400, "Должность: до 100 символов");
  }
  if ("phone" in body) {
    changes.phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!/^[\d+()\s-]{0,30}$/.test(changes.phone)) throw new HttpError(400, "Телефон: цифры, +, пробелы, скобки и «-»");
  }
  if ("birthday" in body) {
    if (body.birthday === "" || body.birthday === null) changes.birthday = null;
    else if (typeof body.birthday === "string" && validBirthday(body.birthday)) changes.birthday = body.birthday;
    else throw new HttpError(400, "Дата рождения: ГГГГ-ММ-ДД, не в будущем");
  }
  if ("departmentId" in body || "role" in body) {
    if (!admin) throw new HttpError(403, "Отдел и роль меняет администратор");
    if ("departmentId" in body) changes.department_id = existingDepartment(body.departmentId);
    if ("role" in body) {
      if (!["user", "editor", "admin"].includes(body.role)) throw new HttpError(400, "role: user, editor или admin");
      changes.role = body.role;
    }
  }
  return changes;
}

// Свой профиль правит сотрудник, любой профиль, отдел и роль — администратор
export async function update(req, res, url, id) {
  const me = requireUser(req);
  const admin = me.role === "admin";
  if (me.id !== id && !admin) throw new HttpError(403, "Недостаточно прав");
  find(id);

  const body = await readJson(req);
  const changes = readProfile(body, admin);
  if ("password" in body && body.password !== "") {
    if (!admin) throw new HttpError(403, "Пароль другого сотрудника меняет администратор");
    if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 100) {
      throw new HttpError(400, "Пароль: от 8 до 100 символов");
    }
    changes.password_hash = await hashPassword(body.password);
    // Старые сессии сотрудника закрываем
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  }
  if (me.id === id && "role" in changes && changes.role !== "admin") {
    throw new HttpError(400, "Нельзя снять роль администратора с себя");
  }

  const columns = Object.keys(changes);
  if (columns.length) {
    db.prepare(`UPDATE users SET ${columns.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
      .run(...columns.map((c) => changes[c]), id);
  }
  send(res, 200, find(id));
}

// Администратор заводит сотрудника вместе с учётной записью для входа
export async function create(req, res) {
  requireRole(req, "admin");
  const body = await readJson(req);
  const changes = readProfile(body, true);
  if (!changes.name) throw new HttpError(400, "Поле name: от 2 до 60 символов");

  const email = requireString(body.email, "email", 5, 100).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Неверный email");
  if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 100) {
    throw new HttpError(400, "Пароль: от 8 до 100 символов");
  }

  const values = { ...changes, email, password_hash: await hashPassword(body.password) };
  const columns = Object.keys(values);
  let result;
  try {
    result = db.prepare(`INSERT INTO users (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
      .run(...columns.map((c) => values[c]));
  } catch (error) {
    if (String(error.message).includes("UNIQUE")) throw new HttpError(409, "Email уже занят");
    throw error;
  }
  send(res, 201, find(Number(result.lastInsertRowid)));
}

export async function remove(req, res, url, id) {
  const me = requireRole(req, "admin");
  find(id);
  if (me.id === id) throw new HttpError(400, "Нельзя удалить себя");
  if (db.prepare("SELECT 1 FROM news WHERE author_id = ?").get(id)) {
    throw new HttpError(409, "У сотрудника есть опубликованные новости: сначала удалите их");
  }
  if (db.prepare("SELECT 1 FROM documents WHERE uploader_id = ?").get(id)) {
    throw new HttpError(409, "Сотрудник загрузил документы: сначала удалите их");
  }
  const { photo } = db.prepare("SELECT photo FROM users WHERE id = ?").get(id);
  db.prepare("DELETE FROM users WHERE id = ?").run(id); // сессии удалятся вместе с ним
  if (photo) await rm(join(UPLOAD_DIR, photo), { force: true });
  send(res, 204);
}

// ----- Фото -----
const MAX_PHOTO = 2 * 1024 * 1024;
const PHOTO_TYPES = { png: "image/png", jpg: "image/jpeg" };

// Тип определяем по содержимому, а не по имени, чтобы под видом фото не приняли что-то другое
function photoKind(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  return null;
}

async function removePhotoFile(id) {
  const { photo } = db.prepare("SELECT photo FROM users WHERE id = ?").get(id);
  if (photo) await rm(join(UPLOAD_DIR, photo), { force: true });
}

export async function uploadPhoto(req, res, url, id) {
  const me = requireUser(req);
  if (me.id !== id && me.role !== "admin") throw new HttpError(403, "Недостаточно прав");
  find(id);
  if (req.headers["content-type"] !== "application/octet-stream" || !req.headers["x-file-name"]) {
    throw new HttpError(415, "Нужен Content-Type: application/octet-stream и заголовок X-File-Name");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_PHOTO) throw new HttpError(413, "Фото больше 2 МБ");
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  const kind = photoKind(buffer);
  if (!kind) throw new HttpError(400, "Нужен файл PNG или JPG");

  const name = `avatar-${randomBytes(8).toString("hex")}.${kind}`;
  await writeFile(join(UPLOAD_DIR, name), buffer);
  await removePhotoFile(id);
  db.prepare("UPDATE users SET photo = ? WHERE id = ?").run(name, id);
  send(res, 200, find(id));
}

export async function deletePhoto(req, res, url, id) {
  const me = requireUser(req);
  if (me.id !== id && me.role !== "admin") throw new HttpError(403, "Недостаточно прав");
  find(id);
  await removePhotoFile(id);
  db.prepare("UPDATE users SET photo = NULL WHERE id = ?").run(id);
  send(res, 200, find(id));
}

export async function getPhoto(req, res, url, id) {
  requireUser(req);
  const row = db.prepare("SELECT photo FROM users WHERE id = ?").get(id);
  if (!row?.photo) throw new HttpError(404, "Фото нет");
  res.writeHead(200, {
    "Content-Type": PHOTO_TYPES[row.photo.split(".").pop()],
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  });
  await pipeline(createReadStream(join(UPLOAD_DIR, row.photo)), res);
}

// ----- Отделы -----
function findDepartment(id) {
  const row = db.prepare("SELECT id, name, parent_id AS parentId FROM departments WHERE id = ?").get(id);
  if (!row) throw new HttpError(404, "Отдел не найден");
  return row;
}

export async function createDepartment(req, res) {
  requireRole(req, "admin");
  const body = await readJson(req);
  const name = requireString(body.name, "name", 2, 60);
  const parentId = existingDepartment(body.parentId);
  const result = db.prepare("INSERT INTO departments (name, parent_id) VALUES (?, ?)").run(name, parentId);
  send(res, 201, findDepartment(Number(result.lastInsertRowid)));
}

export async function updateDepartment(req, res, url, id) {
  requireRole(req, "admin");
  findDepartment(id);
  const body = await readJson(req);

  const name = "name" in body ? requireString(body.name, "name", 2, 60) : undefined;
  let parentId;
  if ("parentId" in body) {
    parentId = existingDepartment(body.parentId);
    // Отдел нельзя вложить в самого себя или в свой дочерний отдел
    for (let current = parentId; current; current = findDepartment(current).parentId) {
      if (current === id) throw new HttpError(400, "Отдел нельзя вложить в самого себя");
    }
  }
  if (name !== undefined) db.prepare("UPDATE departments SET name = ? WHERE id = ?").run(name, id);
  if (parentId !== undefined) db.prepare("UPDATE departments SET parent_id = ? WHERE id = ?").run(parentId, id);
  send(res, 200, findDepartment(id));
}

export function removeDepartment(req, res, url, id) {
  requireRole(req, "admin");
  findDepartment(id);
  if (db.prepare("SELECT 1 FROM departments WHERE parent_id = ?").get(id)) {
    throw new HttpError(409, "В отделе есть вложенные отделы: сначала удалите или перенесите их");
  }
  if (db.prepare("SELECT 1 FROM users WHERE department_id = ?").get(id)) {
    throw new HttpError(409, "В отделе есть сотрудники: сначала переведите их в другой отдел");
  }
  db.prepare("DELETE FROM departments WHERE id = ?").run(id);
  send(res, 204);
}
