// Простое форматирование текста новостей: **жирный**, *курсив*, - список, [текст](https://адрес)
// Текст превращается в элементы страницы по одному, без innerHTML, поэтому вставить скрипт нельзя.
const INLINE = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
const LIST_ITEM = /^\s*[-•]\s+/;

function inline(parent, text) {
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) parent.append(text.slice(last, match.index));
    if (match[1] !== undefined || match[2] !== undefined) {
      const node = document.createElement(match[1] !== undefined ? "strong" : "em");
      inline(node, match[1] ?? match[2]);
      parent.append(node);
    } else {
      const link = document.createElement("a");
      link.href = match[4];
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = match[3];
      parent.append(link);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

export function renderRichText(root, text) {
  root.replaceChildren();
  let list = null;
  let paragraph = null;

  for (const line of text.split("\n")) {
    if (LIST_ITEM.test(line)) {
      paragraph = null;
      if (!list) root.append((list = document.createElement("ul")));
      const item = document.createElement("li");
      inline(item, line.replace(LIST_ITEM, ""));
      list.append(item);
    } else if (!line.trim()) {
      list = paragraph = null;
    } else {
      list = null;
      if (!paragraph) root.append((paragraph = document.createElement("p")));
      else paragraph.append(document.createElement("br"));
      inline(paragraph, line);
    }
  }
}

// Текст без значков форматирования: для коротких превью в карточках
export function plainText(text) {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^\s*[-•]\s+/gm, "• ");
}

// Кнопки над полем ввода: оборачивают выделенный текст нужными значками
export function initToolbar(toolbar, textarea) {
  function wrap(before, after, placeholder) {
    const { selectionStart: start, selectionEnd: end, value } = textarea;
    const selected = value.slice(start, end) || placeholder;
    textarea.setRangeText(`${before}${selected}${after}`, start, end, "end");
    textarea.focus();
    textarea.dispatchEvent(new Event("input"));
  }

  toolbar.addEventListener("click", (event) => {
    const format = event.target.closest("[data-format]")?.dataset.format;
    if (format === "bold") wrap("**", "**", "жирный");
    else if (format === "italic") wrap("*", "*", "курсив");
    else if (format === "list") {
      const { selectionStart: start, selectionEnd: end, value } = textarea;
      const selected = (value.slice(start, end) || "пункт").split("\n").map((line) => `- ${line}`).join("\n");
      textarea.setRangeText(selected, start, end, "end");
      textarea.focus();
      textarea.dispatchEvent(new Event("input"));
    } else if (format === "link") {
      const address = prompt("Адрес ссылки (https://…)", "https://");
      if (address && /^https?:\/\/\S+$/i.test(address) && !address.includes(")")) wrap("[", `](${address})`, "текст ссылки");
    }
  });
}
