// Помощники для запросов и ответов
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function send(res, status, data, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(data === undefined ? undefined : JSON.stringify(data));
}

export async function readJson(req) {
  // Только JSON: чужой сайт не сможет отправить такой запрос обычной формой
  if (!req.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "Нужен Content-Type: application/json");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new HttpError(413, "Слишком большой запрос");
    chunks.push(chunk);
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Некорректный JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Ожидается JSON-объект");
  }
  return body;
}

export function requireString(value, name, min, max) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) {
    throw new HttpError(400, `Поле ${name}: от ${min} до ${max} символов`);
  }
  return text;
}
