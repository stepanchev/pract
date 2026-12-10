// Запуск: node server/server.js
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as auth from "./auth.js";
import * as news from "./news.js";
import * as employees from "./employees.js";
import * as documents from "./documents.js";
import * as dashboard from "./dashboard.js";
import { HttpError, send } from "./http.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);

const routes = [
  ["POST", /^\/api\/auth\/register$/, auth.register],
  ["POST", /^\/api\/auth\/login$/, auth.login],
  ["POST", /^\/api\/auth\/logout$/, auth.logout],
  ["GET", /^\/api\/auth\/me$/, auth.me],
  ["PATCH", /^\/api\/auth\/password$/, auth.changePassword],
  ["GET", /^\/api\/news$/, news.list],
  ["POST", /^\/api\/news$/, news.create],
  ["GET", /^\/api\/news\/(\d+)$/, news.getOne],
  ["PATCH", /^\/api\/news\/(\d+)$/, news.update],
  ["PATCH", /^\/api\/news\/(\d+)\/pin$/, news.pin],
  ["DELETE", /^\/api\/news\/(\d+)$/, news.remove],
  ["GET", /^\/api\/employees$/, employees.list],
  ["POST", /^\/api\/employees$/, employees.create],
  ["GET", /^\/api\/employees\/(\d+)$/, employees.getOne],
  ["DELETE", /^\/api\/employees\/(\d+)$/, employees.remove],
  ["GET", /^\/api\/employees\/(\d+)\/photo$/, employees.getPhoto],
  ["POST", /^\/api\/employees\/(\d+)\/photo$/, employees.uploadPhoto],
  ["DELETE", /^\/api\/employees\/(\d+)\/photo$/, employees.deletePhoto],
  ["PATCH", /^\/api\/employees\/(\d+)$/, employees.update],
  ["GET", /^\/api\/departments$/, employees.departments],
  ["POST", /^\/api\/departments$/, employees.createDepartment],
  ["PATCH", /^\/api\/departments\/(\d+)$/, employees.updateDepartment],
  ["DELETE", /^\/api\/departments\/(\d+)$/, employees.removeDepartment],
  ["GET", /^\/api\/folders$/, documents.folders],
  ["POST", /^\/api\/folders$/, documents.createFolder],
  ["PATCH", /^\/api\/folders\/(\d+)$/, documents.updateFolder],
  ["DELETE", /^\/api\/folders\/(\d+)$/, documents.removeFolder],
  ["GET", /^\/api\/documents$/, documents.list],
  ["POST", /^\/api\/documents$/, documents.upload],
  ["GET", /^\/api\/documents\/(\d+)\/download$/, documents.download],
  ["DELETE", /^\/api\/documents\/(\d+)$/, documents.remove],
  ["GET", /^\/api\/birthdays$/, dashboard.birthdays],
  ["GET", /^\/api\/search$/, dashboard.search],
  ["GET", /^\/api\/quick-links$/, dashboard.listLinks],
  ["POST", /^\/api\/quick-links$/, dashboard.createLink],
  ["DELETE", /^\/api\/quick-links\/(\d+)$/, dashboard.removeLink],
];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

// Отдаём только фронтенд: папка server с базой наружу не видна
async function serveStatic(res, pathname) {
  const path = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const file = resolve(join(ROOT, path));
  const allowed =
    ["index.html", "news.html", "employees.html", "documents.html"].some((page) => file === resolve(ROOT, page)) ||
    ["styles", "scripts", "assets"].some((dir) => file.startsWith(resolve(ROOT, dir) + sep));
  if (!allowed) throw new HttpError(404, "Не найдено");

  let content;
  try {
    content = await readFile(file);
  } catch {
    throw new HttpError(404, "Не найдено");
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(content);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");

    for (const [method, pattern, handler] of routes) {
      const match = url.pathname.match(pattern);
      if (match && req.method === method) {
        return await handler(req, res, url, Number(match[1]));
      }
    }

    if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
      return await serveStatic(res, url.pathname);
    }
    throw new HttpError(404, "Не найдено");
  } catch (error) {
    const status = error.status ?? 500;
    if (status === 500) console.error(error);
    send(res, status, { error: status === 500 ? "Ошибка сервера" : error.message });
  }
}).listen(PORT, () => console.log(`Сервер: http://localhost:${PORT}`));
