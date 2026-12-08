// Страница сотрудников: список, поиск, оргструктура, карточка и редактирование
import { api } from "./api.js";
import { getUser, isAdmin, ROLE_NAMES } from "./auth.js";
import { openDialog, submitWith } from "./dialogs.js";

const state = { search: "", department: null };
let openedFromLink = false;
let departments = [];
let requestId = 0;

const grid = document.getElementById("employee-grid");
const statusBox = document.getElementById("employees-status");
const countBox = document.getElementById("employees-count");
const tree = document.getElementById("org-tree");
const searchInput = document.getElementById("employee-search");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const initials = (name) =>
  name.split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("");

function formatBirthday(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

function setStatus(text) {
  statusBox.textContent = text ?? "";
  statusBox.hidden = !text;
}

function renderTree() {
  const children = new Map();
  departments.forEach((dep) => {
    const key = dep.parentId ?? 0;
    children.set(key, [...(children.get(key) ?? []), dep]);
  });
  const total = (dep) => dep.count + (children.get(dep.id) ?? []).reduce((sum, child) => sum + total(child), 0);

  const makeButton = (label, id, count) => {
    const btn = el("button", "org__item", count === undefined ? label : `${label} (${count})`);
    btn.type = "button";
    btn.classList.toggle("active", state.department === id);
    btn.addEventListener("click", () => {
      state.department = id;
      renderTree();
      updateAdminTools();
      load();
    });
    return btn;
  };

  const branch = (parentId) => {
    const list = el("ul", "org__list");
    (children.get(parentId) ?? []).forEach((dep) => {
      const item = el("li");
      item.append(makeButton(dep.name, dep.id, total(dep)));
      if (children.has(dep.id)) item.append(branch(dep.id));
      list.append(item);
    });
    return list;
  };

  tree.replaceChildren(makeButton("Вся компания", null), branch(0));
}

// ----- Список -----
function renderCard(person) {
  const card = el("button", "employee");
  card.type = "button";
  card.append(el("span", "avatar", initials(person.name)));
  const info = el("span", "employee__info");
  info.append(
    el("span", "employee__name", person.name),
    el("span", "employee__position", person.position || "Должность не указана"),
    el("span", "employee__department", person.department ?? "Без отдела"),
  );
  card.append(info);
  card.addEventListener("click", () => showCard(person));
  return card;
}

async function load() {
  const id = ++requestId;
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("search", state.search.trim());
  if (state.department) params.set("department", state.department);

  try {
    const data = await api(`/employees?${params}`);
    if (id !== requestId) return;
    grid.replaceChildren(...data.items.map(renderCard));
    countBox.textContent = `${data.total} чел.`;
    setStatus(data.items.length ? "" : "Никого не найдено");
  } catch (error) {
    if (id !== requestId) return;
    grid.replaceChildren();
    countBox.textContent = "";
    setStatus(`Не удалось загрузить сотрудников: ${error.message}`);
  }
}

const addButton = document.getElementById("employee-add");
const orgTools = document.getElementById("org-tools");
const depEdit = document.getElementById("dep-edit");
const depDelete = document.getElementById("dep-delete");

function updateAdminTools() {
  addButton.hidden = orgTools.hidden = !isAdmin();
  depEdit.hidden = depDelete.hidden = !isAdmin() || !state.department;
}

async function start() {
  updateAdminTools();
  if (!getUser()) {
    grid.replaceChildren();
    tree.replaceChildren();
    countBox.textContent = "";
    statusBox.replaceChildren("Войдите, чтобы увидеть сотрудников. ");
    const login = el("button", "link-button", "Войти");
    login.type = "button";
    login.addEventListener("click", () => document.getElementById("login-button").click());
    statusBox.append(login);
    statusBox.hidden = false;
    return;
  }
  setStatus(null);
  try {
    departments = await api("/departments");
    if (state.department && !departments.some((dep) => dep.id === state.department)) state.department = null;
    renderTree();
    updateAdminTools();
  } catch (error) {
    setStatus(error.message);
  }
  load();

  const linkedId = Number(new URLSearchParams(location.search).get("id"));
  if (linkedId && !openedFromLink) {
    openedFromLink = true;
    api(`/employees/${linkedId}`).then(showCard).catch(() => {});
  }
}

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.search = searchInput.value;
    if (getUser()) load();
  }, 300);
});

const cardDialog = document.getElementById("employee-dialog");
const editButton = document.getElementById("employee-edit");
let shown = null;

function detail(list, label, value, link) {
  if (!value) return;
  const dd = el("dd");
  if (link) {
    const a = el("a", "", value);
    a.href = link;
    dd.append(a);
  } else {
    dd.textContent = value;
  }
  list.append(el("dt", "", label), dd);
}

function showCard(person) {
  shown = person;
  document.getElementById("employee-avatar").textContent = initials(person.name);
  document.getElementById("employee-name").textContent = person.name;
  document.getElementById("employee-position").textContent = person.position || "Должность не указана";

  const list = document.getElementById("employee-details");
  list.replaceChildren();
  detail(list, "Отдел", person.department);
  detail(list, "Email", person.email, `mailto:${person.email}`);
  detail(list, "Телефон", person.phone, person.phone && `tel:${person.phone.replace(/[^\d+]/g, "")}`);
  detail(list, "День рождения", formatBirthday(person.birthday));
  detail(list, "Роль", ROLE_NAMES[person.role]);

  editButton.hidden = !(isAdmin() || getUser()?.id === person.id);
  document.getElementById("employee-delete").hidden = !isAdmin() || getUser()?.id === person.id;
  openDialog(cardDialog);
}

// ----- Редактирование и создание сотрудника -----
const profileDialog = document.getElementById("profile-dialog");
const profileForm = document.getElementById("profile-form");
const field = (name) => profileForm.elements.namedItem(name);
let creating = false;

// Список отделов с отступами по вложенности; exclude — отдел, который нельзя выбрать
function fillDepartments(select, emptyLabel, exclude = null) {
  select.replaceChildren(new Option(emptyLabel, ""));
  const walk = (parentId, depth) => {
    departments
      .filter((dep) => (dep.parentId ?? null) === parentId && dep.id !== exclude)
      .forEach((dep) => {
        select.append(new Option(`${"\u2003".repeat(depth)}${dep.name}`, dep.id));
        walk(dep.id, depth + 1);
      });
  };
  walk(null, 0);
}

function openProfile(person) {
  creating = !person;
  document.getElementById("profile-title").textContent = creating ? "Новый сотрудник" : "Профиль сотрудника";
  profileForm.reset();
  fillDepartments(field("departmentId"), "Без отдела");

  if (person) {
    field("name").value = person.name;
    field("position").value = person.position;
    field("phone").value = person.phone;
    field("birthday").value = person.birthday ?? "";
    field("departmentId").value = person.departmentId ?? "";
    field("role").value = person.role;
  } else {
    field("departmentId").value = state.department ?? "";
    field("role").value = "user";
  }
  field("email").required = field("password").required = creating;
  field("password").minLength = creating ? 8 : 0;
  profileForm.querySelectorAll("[data-create]").forEach((node) => (node.hidden = !creating));
  profileForm.querySelectorAll("[data-admin]").forEach((node) => (node.hidden = !isAdmin()));

  if (cardDialog.open) cardDialog.close();
  openDialog(profileDialog);
}

editButton.addEventListener("click", () => openProfile(shown));
addButton.addEventListener("click", () => openProfile(null));

profileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(profileForm, async () => {
    const body = {
      name: field("name").value,
      position: field("position").value,
      phone: field("phone").value,
      birthday: field("birthday").value,
    };
    if (isAdmin()) {
      body.departmentId = field("departmentId").value ? Number(field("departmentId").value) : null;
      body.role = field("role").value;
    }
    if (creating) {
      body.email = field("email").value;
      body.password = field("password").value;
      await api("/employees", { method: "POST", body });
    } else {
      await api(`/employees/${shown.id}`, { method: "PATCH", body });
    }
    profileDialog.close();
    start();
  });
});

document.getElementById("employee-delete").addEventListener("click", async () => {
  if (!confirm(`Удалить сотрудника «${shown.name}»? Его учётная запись тоже будет удалена.`)) return;
  try {
    await api(`/employees/${shown.id}`, { method: "DELETE" });
    cardDialog.close();
    start();
  } catch (error) {
    alert(error.message);
  }
});

// ----- Отделы -----
const departmentDialog = document.getElementById("department-dialog");
const departmentForm = document.getElementById("department-form");
let editingDepartment = null;

function openDepartment(dep) {
  editingDepartment = dep;
  document.getElementById("department-title").textContent = dep ? "Изменить отдел" : "Новый отдел";
  departmentForm.reset();
  const parent = departmentForm.elements.namedItem("parentId");
  fillDepartments(parent, "Верхний уровень", dep?.id ?? null);
  departmentForm.elements.namedItem("name").value = dep?.name ?? "";
  // Новый отдел по умолчанию создаётся внутри выбранного
  parent.value = (dep ? dep.parentId : state.department) ?? "";
  openDialog(departmentDialog);
}

document.getElementById("dep-add").addEventListener("click", () => openDepartment(null));
depEdit.addEventListener("click", () => openDepartment(departments.find((dep) => dep.id === state.department)));

departmentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(departmentForm, async () => {
    const parent = departmentForm.elements.namedItem("parentId").value;
    const body = {
      name: departmentForm.elements.namedItem("name").value,
      parentId: parent ? Number(parent) : null,
    };
    if (editingDepartment) await api(`/departments/${editingDepartment.id}`, { method: "PATCH", body });
    else await api("/departments", { method: "POST", body });
    departmentDialog.close();
    start();
  });
});

depDelete.addEventListener("click", async () => {
  const dep = departments.find((item) => item.id === state.department);
  if (!dep || !confirm(`Удалить отдел «${dep.name}»?`)) return;
  try {
    await api(`/departments/${dep.id}`, { method: "DELETE" });
    state.department = null;
    start();
  } catch (error) {
    alert(error.message);
  }
});

document.addEventListener("userchange", start);
