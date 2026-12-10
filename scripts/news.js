// Лента новостей: загрузка с сервера, фильтры, поиск, создание, закрепление
import { api } from "./api.js";
import { canPublish, getUser, isAdmin } from "./auth.js";
import { initToolbar, plainText, renderRichText } from "./richtext.js";
import { openDialog, submitWith } from "./dialogs.js";

const CATEGORY_NAMES = { company: "Компания", product: "Продукт", team: "Команда", events: "События" };

const ICONS = {
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
};

const state = {
  category: "all", search: "", sort: "new", tag: "", pinned: false, since: "",
  page: 1, items: [], total: 0, hasMore: false,
};
let requestId = 0;

const pinnedSlot = document.getElementById("pinned-slot");
const list = document.getElementById("news-list");
const statusBox = document.getElementById("news-status");
const countBox = document.getElementById("news-count");
const moreButton = document.getElementById("more-button");
const sortButton = document.getElementById("sort-button");
const searchInput = document.querySelector(".search > input");
const navButtons = document.querySelectorAll(".nav-button");

// Всё, что пришло с сервера, вставляется как текст (textContent), а не как HTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name, className = "icon") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  for (const [key, value] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })) {
    svg.setAttribute(key, value);
  }
  svg.innerHTML = ICONS[name]; // только наши константы
  return svg;
}

function button(className, label, onClick, child) {
  const node = el("button", className);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  if (child) node.append(child);
  node.addEventListener("click", onClick);
  return node;
}

function formatDate(iso) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return `Сегодня, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Вчера, ${time}`;
  return `${date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}, ${time}`;
}

function tagsBlock(item) {
  const box = el("div", "card__tags");
  item.tags.forEach((tag) => {
    box.append(button("tag", null, () => setTag(tag), document.createTextNode(`#${tag}`)));
  });
  return box;
}

// Клик по тегу в карточке включает тот же фильтр, что и тег в панели
function setTag(tag) {
  state.tag = tag;
  document.dispatchEvent(new CustomEvent("tagsearch", { detail: tag }));
  load(true);
}

// ----- Карточка и закреплённая новость -----
function readArticle(item) {
  document.getElementById("article-meta").textContent =
    `${CATEGORY_NAMES[item.category]} · ${formatDate(item.createdAt)} · ${item.author}`;
  document.getElementById("article-title").textContent = item.title;
  renderRichText(document.getElementById("article-text"), item.text);
  openDialog(document.getElementById("article-dialog"));
}

async function togglePin(item) {
  try {
    await api(`/news/${item.id}/pin`, { method: "PATCH", body: { isPinned: !item.isPinned } });
    load(true);
  } catch (error) {
    alert(error.message);
  }
}

async function removeNews(item) {
  if (!confirm(`Удалить новость «${item.title}»?`)) return;
  try {
    await api(`/news/${item.id}`, { method: "DELETE" });
    load(true);
  } catch (error) {
    alert(error.message);
  }
}

// Править может администратор или автор-редактор
const canEdit = (item) => isAdmin() || (getUser()?.role === "editor" && getUser().id === item.authorId);

function renderCard(item) {
  const card = el("article", "card");
  card.dataset.category = item.category;

  const top = el("div", "card__top");
  const actions = el("div", "card__actions");
  if (canEdit(item)) actions.append(button("", "Изменить", () => openNewsForm(item), icon("edit")));
  if (isAdmin()) {
    const pin = button("", "Закрепить", () => togglePin(item), icon("pin", "icon icon--pin"));
    pin.setAttribute("aria-pressed", "false");
    actions.append(pin, button("", "Удалить", () => removeNews(item), icon("trash")));
  }
  top.append(el("span", "card__category", CATEGORY_NAMES[item.category]), el("span", "card__time", formatDate(item.createdAt)), actions);

  const title = el("h3", "card__title");
  title.append(button("card__title-button", null, () => readArticle(item), document.createTextNode(item.title)));

  const bottom = el("div", "card__bottom");
  bottom.append(el("span", "card__author", item.author), tagsBlock(item));

  card.append(top, title, el("p", "card__text", plainText(item.text)), bottom);
  return card;
}

function renderPinned(item) {
  const box = el("article", "pinned");
  box.dataset.category = item.category;
  const date = new Date(item.createdAt);

  const head = el("div", "pinned__head");
  const badge = el("span", "pinned__badge");
  badge.append(icon("pin", "icon icon--pin"), "Закреплено");
  head.append(badge);
  if (canEdit(item)) head.append(button("pinned__unpin", null, () => openNewsForm(item), document.createTextNode("Изменить")));
  if (isAdmin()) head.append(button("pinned__unpin", null, () => togglePin(item), document.createTextNode("Открепить")));

  const content = el("div", "pinned__content");
  const title = el("h2", "pinned__title");
  title.textContent = item.title;
  const footer = el("div", "pinned__footer");
  const link = button("pinned__link", null, () => readArticle(item), document.createTextNode("Читать новость "));
  link.append(icon("arrow"));
  footer.append(link, el("span", "pinned__meta", `${CATEGORY_NAMES[item.category]} · ${item.author}`));
  content.append(title, el("p", "pinned__text", plainText(item.text)), footer);

  const dateBox = el("div", "pinned__date");
  const day = el("time", "pinned__day", String(date.getDate()).padStart(2, "0"));
  day.dateTime = item.createdAt;
  dateBox.append(
    day,
    el("span", "pinned__month", date.toLocaleDateString("ru-RU", { month: "long" }).toUpperCase()),
    el("span", "", date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })),
  );

  box.append(head, content, dateBox);
  return box;
}

function render() {
  // Закреплённая новость приходит с сервера первой
  const pinned = state.items[0]?.isPinned ? state.items[0] : null;
  pinnedSlot.replaceChildren(...(pinned ? [renderPinned(pinned)] : []));
  list.replaceChildren(...state.items.filter((item) => item !== pinned).map(renderCard));
  countBox.textContent = state.total ? `${state.total} ${plural(state.total)}` : "";
  moreButton.hidden = !state.hasMore;
}

function plural(n) {
  const last = n % 10;
  if (n % 100 >= 11 && n % 100 <= 14) return "публикаций";
  return last === 1 ? "публикация" : last >= 2 && last <= 4 ? "публикации" : "публикаций";
}

function setStatus(text) {
  statusBox.textContent = text ?? "";
  statusBox.hidden = !text;
}

async function load(reset) {
  const id = ++requestId; // ответ устаревшего запроса игнорируем
  if (reset) state.page = 1;

  const params = new URLSearchParams({ category: state.category, sort: state.sort, page: state.page });
  if (state.search.trim()) params.set("search", state.search.trim());
  if (state.tag) params.set("tag", state.tag);
  if (state.pinned) params.set("pinned", "1");
  if (state.since) params.set("since", state.since);

  moreButton.disabled = true;
  try {
    const data = await api(`/news?${params}`);
    if (id !== requestId) return;
    state.items = reset ? data.items : [...state.items, ...data.items];
    state.total = data.total;
    state.hasMore = data.hasMore;
    setStatus(state.items.length ? "" : "Ничего не найдено");
  } catch (error) {
    if (id !== requestId) return;
    state.items = [];
    state.total = 0;
    state.hasMore = false;
    setStatus(`Не удалось загрузить новости: ${error.message}`);
  } finally {
    if (id === requestId) moreButton.disabled = false;
  }
  render();
}

// ----- Управление -----
navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    navButtons.forEach((other) => other.classList.remove("active"));
    btn.classList.add("active");
    state.category = btn.dataset.category;
    load(true);
  });
});

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.search = searchInput.value;
    load(true);
  }, 300);
});

sortButton.addEventListener("click", () => {
  state.sort = state.sort === "new" ? "old" : "new";
  sortButton.querySelector("span").textContent = state.sort === "new" ? "Сначала новые" : "Сначала старые";
  load(true);
});

moreButton.addEventListener("click", () => {
  state.page++;
  load(false);
});

// После входа или выхода меняются кнопки администратора
document.addEventListener("userchange", render);

// Панель фильтров (теги, закреплённые, период)
document.addEventListener("filterschange", (event) => {
  Object.assign(state, event.detail);
  load(true);
});

// ----- Создание и правка новости -----
const createDialog = document.getElementById("create-dialog");
const createForm = document.getElementById("create-form");
const preview = document.getElementById("news-preview");
const textArea = createForm.elements.namedItem("text");
let editing = null;

initToolbar(document.getElementById("news-toolbar"), textArea);
textArea.addEventListener("input", () => renderRichText(preview, textArea.value));

function openNewsForm(item) {
  editing = item ?? null;
  document.getElementById("create-title").textContent = item ? "Изменить новость" : "Новая новость";
  createForm.querySelector(".dialog__submit").textContent = item ? "Сохранить" : "Опубликовать";
  createForm.reset();
  if (item) {
    createForm.elements.namedItem("title").value = item.title;
    createForm.elements.namedItem("category").value = item.category;
    textArea.value = item.text;
    createForm.elements.namedItem("tags").value = item.tags.join(" ");
  }
  renderRichText(preview, textArea.value);
  openDialog(createDialog);
}

document.getElementById("create-button").addEventListener("click", () => {
  if (canPublish()) openNewsForm(null);
});

createForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(createForm, async () => {
    const data = Object.fromEntries(new FormData(createForm));
    const body = { title: data.title, text: data.text, category: data.category, tags: data.tags.split(/[\s,]+/).filter(Boolean) };
    if (editing) await api(`/news/${editing.id}`, { method: "PATCH", body });
    else await api("/news", { method: "POST", body });
    createDialog.close();
    load(true);
  });
});

load(true);

// Переход из поиска: news.html?read=ID открывает новость
const readId = Number(new URLSearchParams(location.search).get("read"));
if (readId) api(`/news/${readId}`).then(readArticle).catch(() => {});
