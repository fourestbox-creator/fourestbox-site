function normalize(text) {
  return text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchScore(entry, query, terms) {
  let score = 0;
  for (const term of terms) {
    if (entry.title.includes(term)) score += 5;
    else if (entry.description.includes(term)) score += 3;
    else if (entry.body.includes(term)) score += 1;
    else return 0;
  }

  if (query && entry.title.includes(query)) score += 10;
  else if (query && entry.description.includes(query)) score += 5;
  return score;
}

export function setupJournalSearch(section) {
  const form = section.querySelector(".journal-search");
  const input = form.querySelector("input");
  const clear = form.querySelector("button");
  const status = section.querySelector(".journal-search-status");
  const grid = section.querySelector(".journal-grid");
  const entries = Array.from(grid.children, (card) => ({
    card,
    title: normalize(card.querySelector("h2").textContent),
    description: normalize(card.querySelector("p").textContent),
    body: normalize(card.dataset.searchBody),
  }));

  function update() {
    const query = normalize(input.value);
    const terms = query ? [...new Set(query.split(" "))] : [];
    const results = entries.map((entry) => ({
      card: entry.card,
      score: terms.length ? matchScore(entry, query, terms) : 1,
    })).sort((a, b) => b.score - a.score);

    let count = 0;
    const ordered = document.createDocumentFragment();
    for (const { card, score } of results) {
      card.hidden = score === 0;
      if (score) count++;
      ordered.append(card);
    }
    grid.append(ordered);
    grid.classList.toggle("is-filtered", terms.length > 0);
    clear.hidden = input.value.length === 0;
    status.hidden = terms.length === 0;
    status.textContent = count === 0 ? "No articles match. Try another keyword." : count === 1 ? "1 article found" : `${count} articles found`;
  }

  form.addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", update);
  clear.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });
  input.disabled = false;
  update();
}

const journal = document.querySelector("#journal-drafts");
if (journal) setupJournalSearch(journal);
