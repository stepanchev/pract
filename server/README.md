# Бэкенд

Нужен Node.js 22.13 или новее. Устанавливать пакеты не нужно.

    npm start                          # http://localhost:3000
    npm run admin -- you@example.com   # права администратора (после регистрации)

| Метод  | Адрес                | Кто может | Тело запроса          |
|--------|----------------------|-----------|-----------------------|
| POST   | /api/auth/register   | все       | email, name, password |
| POST   | /api/auth/login      | все       | email, password       |
| POST   | /api/auth/logout     | все       |                       |
| GET    | /api/auth/me         | вошедшие  |                       |
| GET    | /api/news            | все       | ?category&search&sort=old&page |
| GET    | /api/news/:id        | все       |                       |
| POST   | /api/news            | admin     | title, text, category |
| PATCH  | /api/news/:id/pin    | admin     | isPinned              |
| DELETE | /api/news/:id        | admin     |                       |

Категории: company, product, team, events.
