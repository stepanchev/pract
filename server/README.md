# Бэкенд

Нужен Node.js 22.13 или новее. Устанавливать пакеты не нужно.

    npm start                          # http://localhost:3000
    npm run seed                       # тестовые новости и администратор (один раз)
    npm run role -- you@example.com editor   # роль: admin, editor или user

| Метод  | Адрес                | Кто может | Тело запроса          |
|--------|----------------------|-----------|-----------------------|
| POST   | /api/auth/register   | все       | email, name, password |
| POST   | /api/auth/login      | все       | email, password       |
| POST   | /api/auth/logout     | все       |                       |
| GET    | /api/auth/me         | вошедшие  |                       |
| GET    | /api/news            | все       | ?category&search&sort=old&page |
| GET    | /api/news/:id        | все       |                       |
| POST   | /api/news            | editor, admin | title, text, category, tags[] |
| PATCH  | /api/news/:id/pin    | admin     | isPinned              |
| DELETE | /api/news/:id        | admin     |                       |

Категории: company, product, team, events.

Сотрудники (нужен вход):

| Метод | Адрес                 | Кто может        | Тело запроса |
|-------|-----------------------|------------------|--------------|
| GET   | /api/employees        | вошедшие         | ?search&department (отдел включает вложенные) |
| GET   | /api/employees/:id    | вошедшие         |              |
| PATCH | /api/employees/:id    | сам сотрудник, admin | name, position, phone, birthday (admin ещё departmentId, role) |
| GET   | /api/departments      | вошедшие         |              |

Отделы (admin): POST /api/departments, PATCH и DELETE /api/departments/:id. Сотрудники (admin): POST и DELETE /api/employees.

Документы (нужен вход):

| Метод  | Адрес                        | Кто может             | Тело запроса |
|--------|------------------------------|-----------------------|--------------|
| GET    | /api/folders                 | вошедшие              |              |
| POST   | /api/folders                 | admin                 | name, parentId |
| PATCH  | /api/folders/:id             | admin                 | name, parentId |
| DELETE | /api/folders/:id             | admin                 | (пустая папка) |
| GET    | /api/documents               | вошедшие              | ?folder&search |
| POST   | /api/documents?folder=&title= | editor, admin        | файл в теле, заголовки Content-Type: application/octet-stream и X-File-Name |
| GET    | /api/documents/:id/download  | вошедшие              |              |
| DELETE | /api/documents/:id           | admin или автор-editor |             |

Файлы лежат в server/uploads (до 20 МБ; pdf, doc(x), xls(x), ppt(x), txt, csv, png, jpg, zip).

Главная (нужен вход): GET /api/birthdays, GET /api/search?q=, GET /api/quick-links, POST и DELETE /api/quick-links (admin).

## Дополнения
- `PATCH /api/news/:id` — правка новости (admin или автор-editor)
- `PATCH /api/auth/password` `{current, password}` — смена своего пароля (204)
- `POST /api/employees/:id/photo` (тело — файл, `Content-Type: application/octet-stream`, `X-File-Name`), `GET` и `DELETE` того же адреса — фото png/jpg до 2 МБ (сам сотрудник или admin)
- `PATCH /api/employees/:id` — admin может передать `password` для сброса пароля
