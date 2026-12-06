import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.js";

const { count } = db.prepare("SELECT COUNT(*) AS count FROM news").get();
if (count > 0) {
  console.log("В базе уже есть новости, ничего не добавлено.");
  process.exit(0);
}

let admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
if (!admin) {
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(9).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = (await promisify(scrypt)(password, salt, 64)).toString("hex");
  const result = db.prepare(
    "INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')",
  ).run("admin@uzga.local", "Редакция портала", `${salt}:${hash}`);
  admin = { id: Number(result.lastInsertRowid) };
  console.log(`Администратор: admin@uzga.local\nПароль: ${password}\n(сохраните, повторно он не покажется)`);
}

const day = 24 * 60 * 60 * 1000;
const items = [
  ["events", "Неделя знаний: учимся новому вместе",
    "Пять дней, восемь открытых встреч и опыт коллег из разных команд.\nВыбирайте интересные темы и добавляйте встречи в календарь.",
    ["обучение", "события"], 3 * day],
  ["team", "Знакомьтесь: наша новая команда клиентского опыта",
    "Кто стоит за заботой о клиентах, какие задачи решает команда\nи с какими вопросами к коллегам можно обратиться.",
    ["люди", "знакомство"], 1 * day],
  ["product", "Меньше рутины, больше фокуса: обновление платформы",
    "Единый поиск, быстрые согласования и новый личный кабинет.\nРассказываем, что изменилось и как это поможет в работе.",
    ["обновления", "сервисы"], 0],
  ["company", "Большие планы начинаются с общей встречи",
    "Подведём итоги года и обсудим, что будем создавать дальше.\nВстречаемся на общем собрании команды.",
    ["встреча"], 5 * day],
];

for (const [category, title, text, tags, age] of items) {
  db.prepare(`
    INSERT INTO news (title, text, category, tags, author_id, created_at, search_text, is_pinned)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    title, text, category, JSON.stringify(tags), admin.id,
    new Date(Date.now() - age).toISOString(), `${title} ${text} ${tags.join(" ")}`.toLowerCase(),
    Number(category === "company"),
  );
}
console.log(`Добавлено новостей: ${items.length}`);
