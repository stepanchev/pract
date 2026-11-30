
const sortButton = document.querySelector(".feed-head__sort");
const sortLabel = sortButton.querySelector("span");
const moreButton = document.querySelector(".more-button");

let newestFirst = true;

sortButton.addEventListener("click", () => {
  newestFirst = !newestFirst;
  sortLabel.textContent = newestFirst ? "Сначала новые" : "Сначала старые";
  [...document.querySelectorAll(".card")]
    .reverse()
    .forEach((card) => moreButton.before(card));
});

document.querySelectorAll('.card__actions [aria-label="Закрепить"]').forEach((btn) => {
  btn.setAttribute("aria-pressed", "false");
  btn.addEventListener("click", () => {
    const pressed = btn.getAttribute("aria-pressed") === "true";
    btn.setAttribute("aria-pressed", String(!pressed));
  });
});
