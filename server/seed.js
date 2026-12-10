// Тестовые данные: node server/seed.js
// Добавляет администратора, новости, отделы и сотрудников — только то, чего ещё нет в базе.
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./db.js";
import { UPLOAD_DIR } from "./documents.js";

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

// ----- Новости -----
if (db.prepare("SELECT COUNT(*) AS count FROM news").get().count === 0) {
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
}

// ----- Отделы и сотрудники -----
if (db.prepare("SELECT COUNT(*) AS count FROM departments").get().count === 0) {
  const addDepartment = (name, parent) =>
    Number(db.prepare("INSERT INTO departments (name, parent_id) VALUES (?, ?)").run(name, parent).lastInsertRowid);

  const management = addDepartment("Руководство", null);
  const development = addDepartment("Разработка", null);
  const backend = addDepartment("Backend", development);
  const frontend = addDepartment("Frontend", development);
  const sales = addDepartment("Продажи", null);
  const hr = addDepartment("HR", null);

  db.prepare("UPDATE users SET department_id = ?, position = 'Администратор портала' WHERE id = ?").run(management, admin.id);

  // Демо-сотрудники без входа (у них нет пароля)
  const people = [
    ["Орлов Андрей Викторович", "Директор", management, "1980-03-14", "+7 (495) 000-00-01"],
    ["Смирнова Елена Петровна", "Руководитель разработки", development, "1987-12-08", "+7 (495) 000-00-02"],
    ["Козлов Дмитрий Сергеевич", "Backend-разработчик", backend, "1992-12-10", "+7 (495) 000-00-03"],
    ["Фёдорова Мария Алексеевна", "Backend-разработчик", backend, "1995-06-21", "+7 (495) 000-00-04"],
    ["Новиков Илья Романович", "Frontend-разработчик", frontend, "1996-12-25", "+7 (495) 000-00-05"],
    ["Васильева Анна Игоревна", "Дизайнер интерфейсов", frontend, "1994-09-02", "+7 (495) 000-00-06"],
    ["Морозов Павел Олегович", "Менеджер по продажам", sales, "1989-01-30", "+7 (495) 000-00-07"],
    ["Лебедева Ольга Николаевна", "HR-менеджер", hr, "1991-05-17", "+7 (495) 000-00-08"],
  ];
  people.forEach(([name, position, department, birthday, phone], index) => {
    db.prepare(`
      INSERT INTO users (email, name, password_hash, position, department_id, birthday, phone)
      VALUES (?, ?, '!', ?, ?, ?, ?)
    `).run(`employee${index + 1}@uzga.local`, name, position, department, birthday, phone);
  });
  console.log(`Добавлено сотрудников: ${people.length}`);
}

// ----- Папки и документы -----
if (db.prepare("SELECT COUNT(*) AS count FROM folders").get().count === 0) {
  const addFolder = (name, parent) =>
    Number(db.prepare("INSERT INTO folders (name, parent_id) VALUES (?, ?)").run(name, parent).lastInsertRowid);

  const rules = addFolder("Нормативная документация", null);
  addFolder("Приказы", rules);
  const regulations = addFolder("Положения", rules);
  const handbook = addFolder("Справочник предприятия", null);
  addFolder("Регламенты", handbook);
  addFolder("Шаблоны документов", handbook);

  // Пример документа, чтобы было что скачать
  const text = "Правила внутреннего распорядка (образец)\n\n1. Рабочий день начинается в 9:00.\n2. Обед с 13:00 до 14:00.\n3. Заявки на отпуск подаются за две недели.\n";
  writeFileSync(join(UPLOAD_DIR, "seed-sample-rules"), text);
  db.prepare(`
    INSERT INTO documents (title, filename, stored_name, size, folder_id, uploader_id, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run("Правила внутреннего распорядка", "rules.txt", "seed-sample-rules",
    Buffer.byteLength(text), regulations, admin.id, new Date().toISOString());
  console.log("Добавлены папки и пример документа");
}

// ----- Быстрые ссылки -----
if (db.prepare("SELECT COUNT(*) AS count FROM quick_links").get().count === 0) {
  [["Новости", "news.html"], ["Сотрудники", "employees.html"], ["Документы", "documents.html"]]
    .forEach(([title, url]) => db.prepare("INSERT INTO quick_links (title, url) VALUES (?, ?)").run(title, url));
  console.log("Добавлены быстрые ссылки");
}
