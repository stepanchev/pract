// Главная: последние новости, документы, дни рождения, быстрые ссылки, общий поиск
import { api } from "./api.js";
import { getUser, isAdmin } from "./auth.js";
import { openDialog, submitWith } from "./dialogs.js";

const CATEGORY_NAMES = { company: "Компания", product: "Продукт", team: "Команда", events: "События" };

// Всё, что пришло с сервера, вставляется как текст (textContent), а не как HTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(href, text, className) {
  const a = el("a", className, text);
  a.href = href;
  return a;
}

function fill(listId, nodes, emptyText) {
  const list = document.getElementById(listId);
  list.replaceChildren(...(nodes.length ? nodes : [el("li", "widget__empty", emptyText)]));
}

function needLogin(listId, what) {
  const item = el("li", "widget__empty", `Войдите, чтобы увидеть ${what}.`);
  document.getElementById(listId).replaceChildren(item);
}

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

document.getElementById("today").textContent = new Date().toLocaleDateString("ru-RU", {
  weekday: "long", day: "numeric", month: "long",
});

// ----- Новости (видны всем) -----
async function loadNews() {
  try {
    const data = await api("/news?page=1");
    fill("w-news-list", data.items.slice(0, 4).map((item) => {
      const li = el("li", "widget__item");
      li.append(
        link(`news.html?read=${item.id}`, item.title, "widget__title"),
        el("span", "widget__meta", `${CATEGORY_NAMES[item.category]} · ${formatDate(item.createdAt)}`),
      );
      return li;
    }), "Новостей пока нет");
  } catch (error) {
    fill("w-news-list", [], `Не удалось загрузить: ${error.message}`);
  }
}

// ----- Остальные блоки (после входа) -----
async function loadDocuments() {
  try {
    const data = await api("/documents");
    fill("w-docs-list", data.items.slice(0, 5).map((doc) => {
      const li = el("li", "widget__item");
      li.append(
        link(`/api/documents/${doc.id}/download`, doc.title, "widget__title"),
        el("span", "widget__meta", `${doc.folder} · ${formatDate(doc.uploadedAt)}`),
      );
      return li;
    }), "Документов пока нет");
  } catch (error) {
    fill("w-docs-list", [], `Не удалось загрузить: ${error.message}`);
  }
}

function birthdayText(days) {
  if (days === 0) return "Сегодня";
  if (days === 1) return "Завтра";
  const last = days % 10;
  const word = days % 100 >= 11 && days % 100 <= 14 ? "дней" : last === 1 ? "день" : last >= 2 && last <= 4 ? "дня" : "дней";
  return `Через ${days} ${word}`;
}

async function loadBirthdays() {
  try {
    const data = await api("/birthdays");
    fill("w-birthdays-list", data.map((person) => {
      const li = el("li", "widget__item");
      li.append(
        link(`employees.html?id=${person.id}`, person.name, "widget__title"),
        el("span", `widget__meta${person.daysLeft === 0 ? " widget__meta--today" : ""}`,
          `${birthdayText(person.daysLeft)} · ${formatDate(`${person.birthday}T00:00:00`)}`),
      );
      return li;
    }), "В ближайшие 30 дней дней рождения нет");
  } catch (error) {
    fill("w-birthdays-list", [], `Не удалось загрузить: ${error.message}`);
  }
}

const linkAdd = document.getElementById("link-add");

async function loadLinks() {
  try {
    const links = await api("/quick-links");
    fill("w-links-list", links.map((item) => {
      const li = el("li", "widget__item widget__item--row");
      const a = link(item.url, item.title, "widget__title");
      if (/^https?:/i.test(item.url)) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      li.append(a);
      if (isAdmin()) {
        const remove = el("button", "widget__remove", "×");
        remove.type = "button";
        remove.setAttribute("aria-label", `Удалить ссылку «${item.title}»`);
        remove.addEventListener("click", async () => {
          if (!confirm(`Удалить ссылку «${item.title}»?`)) return;
          try {
            await api(`/quick-links/${item.id}`, { method: "DELETE" });
            loadLinks();
          } catch (error) {
            alert(error.message);
          }
        });
        li.append(remove);
      }
      return li;
    }), "Ссылок пока нет");
  } catch (error) {
    fill("w-links-list", [], `Не удалось загрузить: ${error.message}`);
  }
}

function refresh() {
  linkAdd.hidden = !isAdmin();
  if (getUser()) {
    loadDocuments();
    loadBirthdays();
    loadLinks();
  } else {
    needLogin("w-docs-list", "документы");
    needLogin("w-birthdays-list", "дни рождения");
    needLogin("w-links-list", "быстрые ссылки");
  }
  loadNews();
}

document.addEventListener("userchange", refresh);

// ----- Новая ссылка -----
const linkDialog = document.getElementById("link-dialog");
const linkForm = document.getElementById("link-form");

linkAdd.addEventListener("click", () => {
  linkForm.reset();
  openDialog(linkDialog);
});

linkForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(linkForm, async () => {
    await api("/quick-links", {
      method: "POST",
      body: { title: linkForm.elements.namedItem("title").value, url: linkForm.elements.namedItem("url").value },
    });
    linkDialog.close();
    loadLinks();
  });
});

// ----- Общий поиск -----
const searchInput = document.getElementById("global-search");
const results = document.getElementById("search-results");
let searchTimer;
let searchId = 0;

function group(title, items, build) {
  if (!items.length) return null;
  const box = el("div", "search-results__group");
  box.append(el("h3", "", title));
  const ul = el("ul", "widget__list");
  items.forEach((item) => ul.append(build(item)));
  box.append(ul);
  return box;
}

function resultItem(href, title, meta) {
  const li = el("li", "widget__item");
  li.append(link(href, title, "widget__title"), el("span", "widget__meta", meta));
  return li;
}

async function runSearch() {
  const query = searchInput.value.trim();
  const id = ++searchId;
  if (query.length < 2) {
    results.hidden = true;
    return;
  }
  if (!getUser()) {
    results.replaceChildren(el("p", "widget__empty", "Войдите, чтобы пользоваться поиском."));
    results.hidden = false;
    return;
  }
  try {
    const data = await api(`/search?q=${encodeURIComponent(query)}`);
    if (id !== searchId) return;
    const groups = [
      group("Новости", data.news, (n) => resultItem(`news.html?read=${n.id}`, n.title, CATEGORY_NAMES[n.category])),
      group("Сотрудники", data.employees, (e) => resultItem(`employees.html?id=${e.id}`, e.name, [e.position, e.department].filter(Boolean).join(" · "))),
      group("Документы", data.documents, (d) => resultItem(`/api/documents/${d.id}/download`, d.title, d.filename)),
    ].filter(Boolean);
    results.replaceChildren(...(groups.length ? groups : [el("p", "widget__empty", "Ничего не найдено")]));
  } catch (error) {
    if (id !== searchId) return;
    results.replaceChildren(el("p", "widget__empty", error.message));
  }
  results.hidden = false;
}

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 300);
});
