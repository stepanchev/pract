// Выдать роль: node server/make-admin.js email@example.com [admin|editor|user]
import { db } from "./db.js";

const email = process.argv[2]?.toLowerCase();
const role = process.argv[3] ?? "admin";

if (!["admin", "editor", "user"].includes(role)) {
  console.log("Роль: admin, editor или user");
} else {
  const { changes } = email
    ? db.prepare("UPDATE users SET role = ? WHERE email = ?").run(role, email)
    : { changes: 0 };
  console.log(changes ? `${email}: роль ${role}` : "Пользователь не найден. Сначала зарегистрируйтесь.");
}
