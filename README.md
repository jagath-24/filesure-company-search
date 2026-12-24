# Filesure — Company Search

A production-ready company search page for [filesure.in](https://filesure.in), built for CAs, lawyers and business owners. It searches a register of 600 companies by **current name, old (former) name, or company number (CIN)** — including when the name is misspelt.

## Try it

- Type a misspelling, e.g. **bluepeaks textile** → finds Bluepeak companies, best match first, matched text highlighted.
- Type a former name, e.g. **Everline Foods** → lands on the company under its current name, with a “Found by its old name” note.
- Type a full or partial company number, e.g. **U91543WB1991** → pinpoints the company instantly.
- Narrow with **state** and **status** filters; counts on every pill update live as you type.
- Press **/** anywhere to jump to search; **Esc** clears it. Every search is shareable via the URL (`?q=…&state=…&status=…`).
- Click **View details** on any result for a due-diligence view: the company number decoded segment-by-segment (listing, sector, state, year, Private/Public), what its status means in plain language, a timeline, and similar names. Deep-linkable via `?company=<CIN>`.
- Tick **Compare** on up to three near-twins (e.g. the many Kaveriya Trading companies) and open the side-by-side table — only the fields that differ are highlighted.
- Recent searches are remembered under the search box, and squashed queries like `bluepeaktextiles` still find the company.

Empty, no-match, filter-dead-end and over-long inputs all have dedicated, helpful states with a clear next step (did-you-mean suggestions, closest matches, tips).

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
```

## Test

```bash
npm test         # 19 tests: search engine (typos, old names, CINs, near-twins) + CIN decoder
```

## Build & deploy (any free host)

```bash
npm run build    # outputs static site to dist/
```

The output in `dist/` is plain static files — deploy it anywhere:

- **GitHub Pages:** push this repo, enable Pages with the `dist/` folder (or use a GitHub Action running `npm run build`).
- **Vercel:** import the repo; framework preset *Vite*, build command `npm run build`, output directory `dist`.
- **Netlify:** same settings; publish directory `dist`.

No backend, database or API keys are required. Asset paths are relative (`base: './'` in `vite.config.js`), so the build works from any sub-path.

## How it works

- `src/companies.json` — the 600 companies, converted from `companies.csv` (the CSV itself also ships in `public/` for download).
- `src/cin.js` — CIN (Corporate Identity Number) decoder: splits all 600 CINs into listing / NIC industry & sector / state / year / ownership (PTC/PLC) / registration number, plus plain-language status explanations.
- `src/search.js` — pure fuzzy engine: normalised token scoring across name / old name / CIN, Levenshtein typo tolerance with length-aware thresholds, legal-suffix down-weighting (`Pvt Ltd` ≡ `Private Limited`), phrase bonuses, did-you-mean corrections. Unit-tested in `tests/search.test.mjs`.
- `src/main.js` — UI: search-as-you-type, facet counts, URL-synced state, highlighted matches, copyable CINs, sort options, and all empty states.
- `architecture.md` / `requirements.md` — design rationale and the requirement record behind the build.

## Dataset

600 made-up companies across 10 states (339 Active, 91 Amalgamated, 85 Strike Off, 85 Under Liquidation; 90 carry a former name). Demonstration data only.
