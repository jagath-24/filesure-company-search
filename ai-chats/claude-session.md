# Claude Chat Session — filesure-company-search

## Code review

**User:** https://github.com/jagath-24/filesure-search-enginr-fpr-companies can you find all the mistakes in this?

**Claude:** Code read panniten, tests pass. Now opening the site in a real browser to confirm the bugs.

Base nalla irukku (19/19 tests pass, build works), but submit panna munnaadi idhellaam fix pannunga.

Start here. Unga screenshot-la empty search box-kku mela "very long search" warning and ✕ button theriyudhu. Add this to `src/styles.css`:

```css
[hidden] { display: none !important; }
```

`.notice` and `.clear-btn` set their own display, which overrides the `hidden` attribute.

---

## Major bugs

| Problem | Where |
|---|---|
| Long query warning says it searched the opening words, but it searches everything. "Bluepeak Textiles" plus junk gives 0 results | `render()`, `search.js` |
| State counts ignore the status filter, and vice versa. With Amalgamated selected, "All states" still shows 25 | `renderPills()` |
| When filters hide a valid match, it says "No matches, check spelling" | `render()` |
| "Add to compare" inside the detail drawer doesn't change its label after clicking | `toggleCompare()` |
| "Active" is explained as compliance-current and safe to proceed. Status alone doesn't prove that, and your users are CAs and lawyers | `cin.js` |

---

## Smaller bugs

- "Copy CIN" and "Copy company number" both turn into just "Copy" after clicking.
- `?sort=abc` leaves the sort dropdown blank.
- Typing 1 character shows "No matches", though your requirements promise a "type at least 2" hint.
- "Pvt Ltd" gives 35 results but "private limited" gives 600.
- 87 of 600 companies show no sector. Some codes are missing from your list (like 97-99), others look made up in the data.
- Browser Back doesn't undo searches or close the drawer, because you only use `replaceState`.
- The drawer says it's a modal but doesn't trap keyboard focus.

---

## UI

- The heading breaks into 3 awkward lines: remove the `<br>` or widen `max-width: 16ch`.
- The state filters get cut off with an ugly scrollbar on desktop: use `flex-wrap: wrap`.
- The guidance cards and "How searching works" say the same thing. Delete one.
- CSV download is hidden in the mobile header (the footer link still works).

---

## Cleanup (recruiters notice this)

- The repo name has typos: `enginr-fpr` → `filesure-company-search`.
- `package.json` points to some random Cloudflare repo URL, and `main: index.js` doesn't exist.
- `app.config.ts`, `manus-routes.json` and `assets/icon.png` look like AI-tool leftovers.
- `renderStarter()` has a dead "placeholder" line.
- `npm audit` shows 1 critical and 1 moderate issue in the dev tooling, so upgrade Vite.

---

## Interview tip

Be ready to explain Levenshtein distance and how your ranking works. "How would this scale to 20 lakh companies?" is a likely follow-up: move search to the backend with MySQL full-text (ngram) or Elasticsearch.

Sollunga, I can fix all of these and give you a Kiro-ready zip. 👍
