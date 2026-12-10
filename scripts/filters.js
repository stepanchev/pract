// Панель фильтров: теги, «только закреплённые», период публикации
const tagButtons = document.querySelectorAll(".filters__tag");
const pinnedSwitch = document.querySelector(".filters__switch-input");
const periodSelect = document.querySelector(".filters__select-input");
const resetButton = document.querySelector(".filters__reset");

let tag = "";

// Начало периода считаем в часовом поясе пользователя и отправляем серверу готовой датой
function periodStart(period) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === "week") date.setDate(date.getDate() - 7);
  else if (period === "month") date.setMonth(date.getMonth() - 1);
  else if (period === "year") date.setFullYear(date.getFullYear() - 1);
  else if (period !== "day") return "";
  return date.toISOString();
}

function notify() {
  document.dispatchEvent(new CustomEvent("filterschange", {
    detail: { tag, pinned: pinnedSwitch.checked, since: periodStart(periodSelect.value) },
  }));
}

tagButtons.forEach((btn) => {
  btn.setAttribute("aria-pressed", "false");
  btn.addEventListener("click", () => {
    const selected = btn.textContent.trim().replace(/^#/, "");
    tag = tag === selected ? "" : selected; // повторный клик снимает тег
    tagButtons.forEach((other) => {
      const on = other === btn && tag !== "";
      other.classList.toggle("active", on);
      other.setAttribute("aria-pressed", String(on));
    });
    notify();
  });
});

pinnedSwitch.addEventListener("change", notify);
periodSelect.addEventListener("change", notify);

resetButton.addEventListener("click", () => {
  tag = "";
  pinnedSwitch.checked = false;
  periodSelect.value = "all";
  tagButtons.forEach((btn) => {
    btn.classList.remove("active");
    btn.setAttribute("aria-pressed", "false");
  });
  notify();
});

// Клик по тегу в карточке тоже включает фильтр: подсветим его и в панели
document.addEventListener("tagsearch", (event) => {
  tag = "";
  tagButtons.forEach((btn) => {
    const on = btn.textContent.trim().replace(/^#/, "") === event.detail;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
    if (on) tag = event.detail;
  });
});
