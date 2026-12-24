# Architecture — Filesure Company Search

## Design Movement
Quiet, professional fintech utility — modelled on MCA / registrar search but rebuilt to consumer-product polish. Generous whitespace, one confident purple, tabular numbers everywhere it matters.

## Core Principles
- **Answer first, explain second.** The right company should be first and obvious; every card carries the fields that separate near-twins (CIN, state, status, capital, dates).
- **Forgiving by default.** Typos, old names, partial CINs, "Pvt Ltd" vs "Private Limited" — all resolve silently, with a "matched via old name" note when that path was used.
- **Empty states are guidance, not dead ends.** Every no-result state offers the next action: did-you-mean, drop a filter, shorten the query.
- **Trust signals for professionals.** Status is colour-coded and labelled in words (never colour alone); CINs are monospace and copyable.

## Color Philosophy
Filesure plum-purple (`#7B2CBF` family) on warm off-white. Purple = the brand and the interactive element; everything else stays near-neutral so results read like a register, not a marketing page. Status colours are muted and semantic: emerald (Active), slate-blue (Amalgamated), rose-grey (Strike Off), amber (Under Liquidation).

## Layout Paradigm
Single-column register: header → hero search → filter rail → results. On desktop the filter rail becomes a sticky horizontal bar above a two-column card grid; on mobile filters wrap into horizontally scrollable pill rows so thumbs never hunt.

## Signature Elements
- Pixel-block "F" logomark echoing the Filesure identity.
- Monospace CIN chips with one-tap copy.
- `<mark>` highlighting of the matched name fragment inside each card.

## Interaction Philosophy
Search-as-you-type (120ms debounce), URL-synced state (`?q=&state=&status=`), keyboard: `/` focuses search, `Esc` clears. Cards expand in place to show "why this matched".

## Animation
Subtle: card fade/slide on result change, respect `prefers-reduced-motion`.

## Typography System
Inter (UI + headings, tight tracking) with tabular numerals; ui-monospace/JetBrains Mono for CINs. Fluid scale via clamp.

## Brand Essence
"Company search that understands how people actually type." Precise, calm, forgiving.

## Brand Voice
Plain professional English. Example: "No matches for 'bluepeaks textile' — did you mean Bluepeak Textiles?" / "Found by old name: Everline Foods Pvt Ltd."

## Wordmark & Logo
SVG pixel-F mark + FILESURE wordmark in brand purple, recreated from the reference.

## Signature Brand Color
Filesure Plum `#7B2CBF`.

## Stack
Static Vite site (no backend). Data baked at build time from `companies.csv` into `src/companies.json`; the CSV also ships in `public/` for download. Fuzzy engine in `src/search.js` is pure and unit-tested (`tests/search.test.mjs`), so it can run live in the browser over all 600 rows with no network calls.

## Search design
Normalised token scoring across three fields (current name, old name, company number):
exact CIN substring ≫ phrase match > per-token exact > per-token fuzzy (Levenshtein with length-aware thresholds, prefix and substring bonuses). Legal suffixes (Private Limited, Pvt Ltd, India…) are down-weighted so "Bluepeak" outranks "Bluepeak Trading India Private Limited" noise. Facet counts (state/status) recompute against the query-matched set so filter pills always show live numbers.
