// Новости: список, одна новость, создание, закрепление, удаление
import { db } from "./db.js";
import { requireRole } from "./auth.js";
import { HttpError, send, readJson, requireString } from "./http.js";

export const CATEGORIES = ["company", "product", "team", "events"];
const PAGE_SIZE = 10;

const SELECT = `
  SELECT news.id, title, text, category, tags, users.name AS author, author_id AS authorId,
         is_pinned AS isPinned, created_at AS createdAt
  FROM news JOIN users ON users.id = news.author_id
`;

const toJson = (row) => ({ ...row, tags: JSON.parse(row.tags), isPinned: Boolean(row.isPinned) });

function findNews(id) {
  const row = db.prepare(`${SELECT} WHERE news.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Новость не найдена");
  return toJson(row);
}

function parseTags(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 5) throw new HttpError(400, "tags: не больше 5 тегов");
  const tags = value.map((tag) => {
    const clean = typeof tag === "string" ? tag.trim().replace(/^#/, "").toLowerCase() : "";
    if (!/^[\p{L}\p{N}_-]{1,30}$/u.test(clean)) {
      throw new HttpError(400, "Тег: буквы, цифры, «-» и «_», до 30 символов");
    }
    return clean;
  });
  return [...new Set(tags)];
}

export function list(req, res, url) {
  const category = url.searchParams.get("category");
  const search = url.searchParams.get("search")?.trim().toLowerCase().replace(/^#/, "");
  const order = url.searchParams.get("sort") === "old" ? "ASC" : "DESC";
  const tag = url.searchParams.get("tag")?.trim().toLowerCase().replace(/^#/, "");
  const since = url.searchParams.get("since");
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
  if (tag) {
    // Теги лежат в JSON-строке; ищем тег вместе с кавычками, чтобы «лю» не находило «люди»
    where.push("instr(tags, ?) > 0");
    params.push(`"${tag}"`);
  }
  if (url.searchParams.get("pinned") === "1") where.push("is_pinned = 1");
  if (since) {
    if (Number.isNaN(Date.parse(since))) throw new HttpError(400, "since: дата в формате ISO");
    where.push("created_at >= ?");
    params.push(new Date(since).toISOString());
  }
  const condition = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM news ${condition}`).get(...params);
  // Закреплённая новость всегда первая
  const rows = db.prepare(`
    ${SELECT} ${condition}
    ORDER BY is_pinned DESC, created_at ${order}, news.id ${order}
    LIMIT ? OFFSET ?
  `).all(...params, PAGE_SIZE, (page - 1) * PAGE_SIZE);

  send(res, 200, { items: rows.map(toJson), total, page, hasMore: page * PAGE_SIZE < total });
}

export function getOne(req, res, url, id) {
  send(res, 200, findNews(id));
}

// Публиковать могут редактор и администратор
export async function create(req, res) {
  const user = requireRole(req, "editor", "admin");
  const body = await readJson(req);
  const title = requireString(body.title, "title", 3, 150);
  const text = requireString(body.text, "text", 3, 5000);
  const tags = parseTags(body.tags);
  if (!CATEGORIES.includes(body.category)) {
    throw new HttpError(400, `category: одно из ${CATEGORIES.join(", ")}`);
  }

  const result = db.prepare(`
    INSERT INTO news (title, text, category, tags, author_id, created_at, search_text)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    title, text, body.category, JSON.stringify(tags), user.id, new Date().toISOString(),
    `${title} ${text} ${tags.join(" ")}`.toLowerCase(),
  );

  send(res, 201, findNews(Number(result.lastInsertRowid)));
}

// Править может администратор или автор-редактор
export async function update(req, res, url, id) {
  const user = requireRole(req, "editor", "admin");
  const current = findNews(id);
  if (user.role !== "admin" && current.authorId !== user.id) throw new HttpError(403, "Недостаточно прав");

  const body = await readJson(req);
  const title = requireString(body.title, "title", 3, 150);
  const text = requireString(body.text, "text", 3, 5000);
  const tags = parseTags(body.tags);
  if (!CATEGORIES.includes(body.category)) {
    throw new HttpError(400, `category: одно из ${CATEGORIES.join(", ")}`);
  }

  db.prepare("UPDATE news SET title = ?, text = ?, category = ?, tags = ?, search_text = ? WHERE id = ?").run(
    title, text, body.category, JSON.stringify(tags), `${title} ${text} ${tags.join(" ")}`.toLowerCase(), id,
  );
  send(res, 200, findNews(id));
}

export async function pin(req, res, url, id) {
  requireRole(req, "admin");
  const { isPinned } = await readJson(req);
  if (typeof isPinned !== "boolean") throw new HttpError(400, "isPinned: true или false");
  findNews(id);

  // Закреплённой может быть только одна новость, как на макете
  if (isPinned) db.prepare("UPDATE news SET is_pinned = 0").run();
  db.prepare("UPDATE news SET is_pinned = ? WHERE id = ?").run(Number(isPinned), id);

  send(res, 200, findNews(id));
}

export function remove(req, res, url, id) {
  requireRole(req, "admin");
  findNews(id);
  db.prepare("DELETE FROM news WHERE id = ?").run(id);
  send(res, 204);
}
