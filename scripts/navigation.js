const navigationButtons = document.querySelectorAll(".nav-button");
const searchInput = document.querySelector(".search > input");
const news = document.querySelectorAll(".pinned, .card");
const emptyMessage = document.querySelector(".news-empty");
const unpinButton = document.querySelector(".pinned__unpin");

let category = "all";
let isUnpinned = false;

function filterNews() {
  const query = searchInput.value.trim().toLowerCase();
  let visible = 0;

  news.forEach((item) => {
    const matches =
      (category === "all" || item.dataset.category === category) &&
      item.textContent.toLowerCase().includes(query) &&
      !(isUnpinned && item.classList.contains("pinned"));

    item.hidden = !matches;
    if (matches) visible++;
  });

  emptyMessage.hidden = visible > 0;
}

navigationButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    navigationButtons.forEach((button) => button.classList.remove("active"));
    btn.classList.add("active");
    category = btn.dataset.category;
    filterNews();
  });
});

searchInput.addEventListener("input", filterNews);

unpinButton.addEventListener("click", () => {
  isUnpinned = true;
  filterNews();
});
