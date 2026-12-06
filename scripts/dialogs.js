// Общие функции окон
export function openDialog(dialog) {
  dialog.querySelector(".form-error")?.setAttribute("hidden", "");
  dialog.showModal();
}

export function showError(form, message) {
  const box = form.querySelector(".form-error");
  box.textContent = message;
  box.hidden = false;
}

// Кнопки «Отмена» и клик по затемнению закрывают окно
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("mousedown", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

// Кнопка отправки блокируется на время запроса, чтобы не нажать дважды
export async function submitWith(form, action) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await action();
  } catch (error) {
    showError(form, error.message);
  } finally {
    button.disabled = false;
  }
}
