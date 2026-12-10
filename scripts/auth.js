// Вход, регистрация, выход
import { api } from "./api.js";
import { openDialog, submitWith } from "./dialogs.js";

export const ROLE_NAMES = { user: "Сотрудник", editor: "Редактор", admin: "Администратор" };

let user = null;
export const getUser = () => user;
export const canPublish = () => user?.role === "editor" || user?.role === "admin";
export const isAdmin = () => user?.role === "admin";

const userName = document.getElementById("user-name");
const loginButton = document.getElementById("login-button");
const logoutButton = document.getElementById("logout-button");
const createButton = document.getElementById("create-button");

function setUser(value) {
  user = value;
  userName.hidden = logoutButton.hidden = !user;
  loginButton.hidden = Boolean(user);
  if (createButton) createButton.hidden = !canPublish();
  userName.replaceChildren();
  if (user) {
    const link = document.createElement("a");
    link.href = `employees.html?id=${user.id}`;
    link.title = "Мой профиль";
    link.textContent = `${user.name} · ${ROLE_NAMES[user.role]}`;
    userName.append(link);
  }
  document.dispatchEvent(new CustomEvent("userchange"));
}

const dialog = document.getElementById("auth-dialog");
const form = document.getElementById("auth-form");
const nameField = document.getElementById("auth-name-field");
const switchButton = document.getElementById("auth-switch");
let registering = false;

function setMode(register) {
  registering = register;
  document.getElementById("auth-title").textContent = register ? "Регистрация" : "Вход";
  form.querySelector(".dialog__submit").textContent = register ? "Зарегистрироваться" : "Войти";
  switchButton.textContent = register ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться";
  nameField.hidden = !register;
  nameField.querySelector("input").required = register;
  form.password.autocomplete = register ? "new-password" : "current-password";
  form.password.minLength = register ? 8 : 1;
}

loginButton.addEventListener("click", () => {
  setMode(false);
  form.reset();
  openDialog(dialog);
});
switchButton.addEventListener("click", () => setMode(!registering));

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submitWith(form, async () => {
    const data = Object.fromEntries(new FormData(form));
    const body = registering ? data : { email: data.email, password: data.password };
    setUser(await api(registering ? "/auth/register" : "/auth/login", { method: "POST", body }));
    dialog.close();
  });
});

logoutButton.addEventListener("click", async () => {
  await api("/auth/logout", { method: "POST" }).catch(() => {});
  setUser(null);
});

// При загрузке страницы проверяем, вошёл ли пользователь раньше
api("/auth/me").then(setUser).catch(() => setUser(null));
