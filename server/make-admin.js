
import { db } from "./db.js";

const email = process.argv[2]?.toLowerCase();
const { changes } = email
  ? db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email)
  : { changes: 0 };

console.log(changes ? `${email} теперь администратор` : "Пользователь не найден. Сначала зарегистрируйтесь.");
