//Переключение темы
const themeSwitch = document.getElementById("them-switch");
const moonIcon = themeSwitch.querySelector(".preview-icon:not(.lucide-sun)");
const sunIcon = themeSwitch.querySelector(".lucide-sun");

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  moonIcon.classList.toggle("hidden", theme === "dark");
  sunIcon.classList.toggle("hidden", theme !== "dark");
}
setTheme(localStorage.getItem("theme") ?? "light");

themeSwitch.addEventListener("click", () => {
  const theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", theme);
  setTheme(theme);
});

const date = new Date();

document.getElementById("day").textContent = date.getDate();
document.getElementById("month").textContent = date
  .toLocaleDateString("ru-RU", { day: "numeric", month: "long" })
  .split(" ")[1];
document.getElementById("weekday").textContent = date.toLocaleDateString(
  "ru-RU",
  {
    weekday: "long",
  },
);
