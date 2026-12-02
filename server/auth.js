// Регистрация, вход, выход и проверка прав
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.js";
import { HttpError, send, readJson, requireString } from "./http.js";

const scryptAsync = promisify(scrypt);
const WEEK = 7 * 24 * 60 * 60; // секунды

// Пароль не храним: только соль и хеш
async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scryptAsync(password, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
}

async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const actual = await scryptAsync(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function getToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)session=([a-f0-9]{64})/)?.[1];
}

const cookie = (token, maxAge) =>
  `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}` +
  (process.env.NODE_ENV === "production" ? "; Secure" : "");

function startSession(res, status, user) {
  const token = randomBytes(32).toString("hex");
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    sha256(token), user.id, Date.now() + WEEK * 1000,
  );
  const { id, email, name, role } = user;
  send(res, status, { id, email, name, role }, { "Set-Cookie": cookie(token, WEEK) });
}

export function currentUser(req) {
  const token = getToken(req);
  if (!token) return null;
  return db.prepare(`
    SELECT users.id, email, name, role FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE token_hash = ? AND expires_at > ?
  `).get(sha256(token), Date.now()) ?? null;
}

export function requireAdmin(req) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, "Нужно войти");
  if (user.role !== "admin") throw new HttpError(403, "Недостаточно прав");
  return user;
}

export async function register(req, res) {
  const body = await readJson(req);
  const email = requireString(body.email, "email", 5, 100).toLowerCase();
  const name = requireString(body.name, "name", 2, 60);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Неверный email");
  if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 100) {
    throw new HttpError(400, "Пароль: от 8 до 100 символов");
  }

  const passwordHash = await hashPassword(body.password);
  let result;
  try {
    result = db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)")
      .run(email, name, passwordHash);
  } catch (error) {
    if (String(error.message).includes("UNIQUE")) throw new HttpError(409, "Email уже занят");
    throw error;
  }
  startSession(res, 201, { id: Number(result.lastInsertRowid), email, name, role: "user" });
}

export async function login(req, res) {
  const body = await readJson(req);
  const email = requireString(body.email, "email", 1, 100).toLowerCase();
  const password = requireString(body.password, "password", 1, 100) && body.password;

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  // Одно сообщение на оба случая, чтобы не подсказывать, есть ли такой email
  if (!user || !(await checkPassword(password, user.password_hash))) {
    throw new HttpError(401, "Неверный email или пароль");
  }
  startSession(res, 200, user);
}

export function logout(req, res) {
  const token = getToken(req);
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  send(res, 204, undefined, { "Set-Cookie": cookie("", 0) });
}

export function me(req, res) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, "Нужно войти");
  send(res, 200, user);
}
