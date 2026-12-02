// Новости: список, одна новость, создание, закрепление, удаление
import { db } from "./db.js";
import { requireAdmin } from "./auth.js";
import { HttpError, send, readJson, requireString } from "./http.js";

const CATEGORIES = ["company", "product", "team", "events"];
const PAGE_SIZE = 10;

const SELECT = `
  SELECT news.id, title, text, category, users.name AS author,
         is_pinned AS isPinned, created_at AS createdAt
  FROM news JOIN users ON users.id = news.author_id
`;

const toJson = (row) => ({ ...row, isPinned: Boolean(row.isPinned) });

function findNews(id) {
  const row = db.prepare(`${SELECT} WHERE news.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Новость не найдена");
  return toJson(row);
}

export function list(req, res, url) {
  const category = url.searchParams.get("category");
  const search = url.searchParams.get("search")?.trim().toLowerCase();
  const order = url.searchParams.get("sort") === "old" ? "ASC" : "DESC";
  const page = Math.min(10_000, Math.max(1, Number.parseInt(url.searchParams.get("page"), 10) || 1));

  const where = [];
  const params = [];
  if (category && category !== "all") {
    where.push("category = ?");
    params.push(category);
  }
  if (search) {
    where.push("instr(search_text, ?) > 0");
    params.push(search);
  }
  const condition = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM news ${condition}`).get(...params);
  const rows = db.prepare(`
    ${SELECT} ${condition}
    ORDER BY created_at ${order}, news.id ${order}
    LIMIT ? OFFSET ?
  `).all(...params, PAGE_SIZE, (page - 1) * PAGE_SIZE);

  send(res, 200, { items: rows.map(toJson), total, page, hasMore: page * PAGE_SIZE < total });
}

export function getOne(req, res, url, id) {
  send(res, 200, findNews(id));
}

export async function create(req, res) {
  const user = requireAdmin(req);
  const body = await readJson(req);
  const title = requireString(body.title, "title", 3, 150);
  const text = requireString(body.text, "text", 3, 5000);
  if (!CATEGORIES.includes(body.category)) {
    throw new HttpError(400, `category: одно из ${CATEGORIES.join(", ")}`);
  }

  const result = db.prepare(`
    INSERT INTO news (title, text, category, author_id, created_at, search_text)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(title, text, body.category, user.id, new Date().toISOString(), `${title} ${text}`.toLowerCase());

  send(res, 201, findNews(Number(result.lastInsertRowid)));
}

export async function pin(req, res, url, id) {
  requireAdmin(req);
  const { isPinned } = await readJson(req);
  if (typeof isPinned !== "boolean") throw new HttpError(400, "isPinned: true или false");
  findNews(id);

  // Закреплённой может быть только одна новость, как на макете
  if (isPinned) db.prepare("UPDATE news SET is_pinned = 0").run();
  db.prepare("UPDATE news SET is_pinned = ? WHERE id = ?").run(Number(isPinned), id);

  send(res, 200, findNews(id));
}

export function remove(req, res, url, id) {
  requireAdmin(req);
  findNews(id);
  db.prepare("DELETE FROM news WHERE id = ?").run(id);
  send(res, 204);
}
