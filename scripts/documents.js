// Страница документов: папки, поиск, загрузка, скачивание
import { api, uploadFile } from "./api.js";
import { getUser, isAdmin, canPublish } from "./auth.js";
import { openDialog, submitWith } from "./dialogs.js";

const MAX_SIZE = 20 * 1024 * 1024;
const state = { search: "", folder: null };
let folders = [];
let requestId = 0;

const list = document.getElementById("document-list");
const statusBox = document.getElementById("documents-status");
const countBox = document.getElementById("documents-count");
const tree = document.getElementById("folder-tree");
const searchInput = document.getElementById("document-search");
const uploadButton = document.getElementById("upload-button");
const tools = document.getElementById("folder-tools");
const folderEdit = document.getElementById("folder-edit");
const folderDelete = document.getElementById("folder-delete");

// Всё, что пришло с сервера, вставляется как текст (textContent), а не как HTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

function setStatus(text) {
  statusBox.textContent = text ?? "";
  statusBox.hidden = !text;
}

function updateTools() {
  uploadButton.hidden = !canPublish();
  tools.hidden = !isAdmin();
  folderEdit.hidden = folderDelete.hidden = !isAdmin() || !state.folder;
}

// ----- Дерево папок -----
function renderTree() {
  const children = new Map();
  folders.forEach((folder) => {
    const key = folder.parentId ?? 0;
    children.set(key, [...(children.get(key) ?? []), folder]);
  });
  const total = (folder) => folder.count + (children.get(folder.id) ?? []).reduce((sum, child) => sum + total(child), 0);

  const makeButton = (label, id, count) => {
    const btn = el("button", "org__item", count === undefined ? label : `${label} (${count})`);
    btn.type = "button";
    btn.classList.toggle("active", state.folder === id);
    btn.addEventListener("click", () => {
      state.folder = id;
      renderTree();
      updateTools();
      load();
    });
    return btn;
  };

  const branch = (parentId) => {
    const ul = el("ul", "org__list");
    (children.get(parentId) ?? []).forEach((folder) => {
      const item = el("li");
      item.append(makeButton(folder.name, folder.id, total(folder)));
      if (children.has(folder.id)) item.append(branch(folder.id));
      ul.append(item);
    });
    return ul;
  };

  tree.replaceChildren(makeButton("Все документы", null), branch(0));
}

// Список папок с отступами; exclude — папка, которую выбрать нельзя
function fillFolders(select, emptyLabel, exclude = null) {
  select.replaceChildren(...(emptyLabel ? [new Option(emptyLabel, "")] : []));
  const walk = (parentId, depth) => {
    folders
      .filter((folder) => (folder.parentId ?? null) === parentId && folder.id !== exclude)
      .forEach((folder) => {
        select.append(new Option(`${" ".repeat(depth)}${folder.name}`, folder.id));
        walk(folder.id, depth + 1);
      });
  };
  walk(null, 0);
}

// ----- Список документов -----
async function removeDocument(doc) {
  if (!confirm(`Удалить документ «${doc.title}»?`)) return;
  try {
    await api(`/documents/${doc.id}`, { method: "DELETE" });
    start();
  } catch (error) {
    alert(error.message);
  }
}

function renderDocument(doc) {
  const item = el("li", "document");
  const extension = doc.filename.includes(".") ? doc.filename.split(".").pop().toUpperCase().slice(0, 5) : "FILE";

  const info = el("div", "document__info");
  info.append(
    el("span", "document__title", doc.title),
    el("span", "document__meta", `${doc.filename} · ${formatSize(doc.size)} · ${doc.folder} · ${doc.uploader} · ${formatDate(doc.uploadedAt)}`),
  );

  const actions = el("div", "document__actions");
  const download = el("a", "document__download", "Скачать");
  download.href = `/api/documents/${doc.id}/download`;
  actions.append(download);
  const me = getUser();
  if (me && (me.role === "admin" || (me.role === "editor" && doc.uploader === me.name))) {
    const remove = el("button", "document__remove", "Удалить");
    remove.type = "button";
    remove.addEventListener("click", () => removeDocument(doc));
    actions.append(remove);
  }

  item.append(el("span", "document__type", extension), info, actions);
  return item;
}

async function load() {
  const id = ++requestId;
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("search", state.search.trim());
  if (state.folder) params.set("folder", state.folder);

  try {
    const data = await api(`/documents?${params}`);
    if (id !== requestId) return;
    list.replaceChildren(...data.items.map(renderDocument));
    countBox.textContent = `${data.total} шт.`;
    setStatus(data.items.length ? "" : "Документов нет");
  } catch (error) {
    if (id !== requestId) return;
    list.replaceChildren();
    countBox.textContent = "";
    setStatus(`Не удалось загрузить документы: ${error.message}`);
  }
}

async function start() {
  updateTools();
  if (!getUser()) {
    list.replaceChildren();
    tree.replaceChildren();
    countBox.textContent = "";
    statusBox.replaceChildren("Войдите, чтобы увидеть документы. ");
    const login = el("button", "link-button", "Войти");
    login.type = "button";
    login.addEventListener("click", () => document.getElementById("login-button").click());
    statusBox.append(login);
    statusBox.hidden = false;
    return;
  }
  setStatus(null);
  try {
    folders = await api("/folders");
    if (state.folder && !folders.some((folder) => folder.id === state.folder)) state.folder = null;
    renderTree();
    updateTools();
  } catch (error) {
    setStatus(error.message);
  }
  load();
}

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.search = searchInput.value;
    if (getUser()) load();
  }, 300);
});

// ----- Загрузка -----
const uploadDialog = document.getElementById("upload-dialog");
const uploadForm = document.getElementById("upload-form");

uploadButton.addEventListener("click", () => {
  uploadForm.reset();
  fillFolders(uploadForm.elements.namedItem("folder"), null);
  uploadForm.elements.namedItem("folder").value = state.folder ?? "";
  openDialog(uploadDialog);
});

uploadForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(uploadForm, async () => {
    const file = uploadForm.elements.namedItem("file").files[0];
    if (!file) throw new Error("Выберите файл");
    if (file.size > MAX_SIZE) throw new Error("Файл больше 20 МБ");
    const params = new URLSearchParams({
      folder: uploadForm.elements.namedItem("folder").value,
      title: uploadForm.elements.namedItem("title").value,
    });
    await uploadFile(`/documents?${params}`, file);
    uploadDialog.close();
    start();
  });
});

// ----- Папки -----
const folderDialog = document.getElementById("folder-dialog");
const folderForm = document.getElementById("folder-form");
let editingFolder = null;

function openFolder(folder) {
  editingFolder = folder;
  document.getElementById("folder-title").textContent = folder ? "Изменить папку" : "Новая папка";
  folderForm.reset();
  const parent = folderForm.elements.namedItem("parentId");
  fillFolders(parent, "Верхний уровень", folder?.id ?? null);
  folderForm.elements.namedItem("name").value = folder?.name ?? "";
  parent.value = (folder ? folder.parentId : state.folder) ?? "";
  openDialog(folderDialog);
}

document.getElementById("folder-add").addEventListener("click", () => openFolder(null));
folderEdit.addEventListener("click", () => openFolder(folders.find((folder) => folder.id === state.folder)));

folderForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(folderForm, async () => {
    const parent = folderForm.elements.namedItem("parentId").value;
    const body = {
      name: folderForm.elements.namedItem("name").value,
      parentId: parent ? Number(parent) : null,
    };
    if (editingFolder) await api(`/folders/${editingFolder.id}`, { method: "PATCH", body });
    else await api("/folders", { method: "POST", body });
    folderDialog.close();
    start();
  });
});

folderDelete.addEventListener("click", async () => {
  const folder = folders.find((item) => item.id === state.folder);
  if (!folder || !confirm(`Удалить папку «${folder.name}»?`)) return;
  try {
    await api(`/folders/${folder.id}`, { method: "DELETE" });
    state.folder = null;
    start();
  } catch (error) {
    alert(error.message);
  }
});

document.addEventListener("userchange", start);
