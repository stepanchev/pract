// Главная страница: дни рождения, быстрые ссылки, общий поиск
import { db } from "./db.js";
import { requireUser, requireRole } from "./auth.js";
import { HttpError, send, readJson, requireString } from "./http.js";

const DAY = 24 * 60 * 60 * 1000;

// Ближайшие дни рождения в ближайшие 30 дней
export function birthdays(req, res) {
  requireUser(req);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const rows = db.prepare(`
    SELECT users.id, users.name, users.position, users.birthday, departments.name AS department
    FROM users LEFT JOIN departments ON departments.id = users.department_id
    WHERE users.birthday IS NOT NULL
  `).all();

  const items = rows
    .map((row) => {
      const [, month, day] = row.birthday.split("-").map(Number);
      let next = new Date(today.getFullYear(), month - 1, day);
      if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
      return { ...row, daysLeft: Math.round((next - today) / DAY) };
    })
    .filter((row) => row.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, "ru"));

  send(res, 200, items);
}

// Поиск по новостям, сотрудникам и документам
export function search(req, res, url) {
  requireUser(req);
  const query = url.searchParams.get("q")?.trim().toLowerCase().replace(/^#/, "") ?? "";
  if (query.length < 2) throw new HttpError(400, "Введите хотя бы 2 символа");

  const news = db.prepare(`
    SELECT id, title, category FROM news
    WHERE instr(search_text, ?) > 0 ORDER BY created_at DESC LIMIT 5
  `).all(query);

  const employees = db.prepare(`
    SELECT users.id, users.name, users.position, departments.name AS department, users.email
    FROM users LEFT JOIN departments ON departments.id = users.department_id
  `).all()
    .filter((row) => [row.name, row.position, row.department, row.email].join(" ").toLowerCase().includes(query))
    .slice(0, 5);

  const documents = db.prepare("SELECT id, title, filename FROM documents ORDER BY uploaded_at DESC").all()
    .filter((row) => `${row.title} ${row.filename}`.toLowerCase().includes(query))
    .slice(0, 5);

  send(res, 200, { news, employees, documents });
}

// ----- Быстрые ссылки -----
// Принимаем только адреса http(s) и относительные пути, чтобы нельзя было сохранить javascript:
function validUrl(value) {
  const text = typeof value === "string" ? value.trim() : "";
  const absolute = /^https?:\/\/[^\s]+$/i.test(text);
  const relative = /^[\w\-./]+(\?[^\s]*)?$/.test(text) && !text.startsWith("//");
  if (text.length > 300 || !(absolute || relative)) {
    throw new HttpError(400, "Ссылка: адрес http(s):// или страница сайта, например documents.html");
  }
  return text;
}

export function listLinks(req, res) {
  requireUser(req);
  send(res, 200, db.prepare("SELECT id, title, url FROM quick_links ORDER BY id").all());
}

export async function createLink(req, res) {
  requireRole(req, "admin");
  const body = await readJson(req);
  const title = requireString(body.title, "title", 2, 40);
  const linkUrl = validUrl(body.url);
  if (db.prepare("SELECT COUNT(*) AS count FROM quick_links").get().count >= 12) {
    throw new HttpError(409, "Не больше 12 быстрых ссылок");
  }
  const result = db.prepare("INSERT INTO quick_links (title, url) VALUES (?, ?)").run(title, linkUrl);
  send(res, 201, { id: Number(result.lastInsertRowid), title, url: linkUrl });
}

export function removeLink(req, res, url, id) {
  requireRole(req, "admin");
  const { changes } = db.prepare("DELETE FROM quick_links WHERE id = ?").run(id);
  if (!changes) throw new HttpError(404, "Ссылка не найдена");
  send(res, 204);
}
