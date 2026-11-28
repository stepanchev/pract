//Переключение темы
const themeSwitch = document.getElementById("them-switch");

themeSwitch.addEventListener("click", () => {
  const moonMode = document.querySelector(".preview-icon");
  const sunMode = document.querySelector(".lucide-sun");

  moonMode.classList.toggle("hidden");
  sunMode.classList.toggle("hidden");
});

//Данные даты
const date = new Date();

const day = date.getDate();

const month = date.toLocaleString("ru-RU", {
  month: "long"
});

const weekday = date.toLocaleString("ru-RU", {
  weekday: "long"
});

document.getElementById("day").textContent = day;
document.getElementById("month").textContent = month;
document.getElementById("weekday").textContent = weekday;