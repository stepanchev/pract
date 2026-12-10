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
