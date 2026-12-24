# Requirements — Filesure Company Search

Source: Filesure careers project brief + provided `companies.csv` (600 companies).

## Functional
1. Search by current name, old (former) name, or company number (CIN) — including partial CINs.
2. Tolerate spelling mistakes (single-token and multi-token), transpositions, extra/missing words, and legal-suffix variations (Pvt Ltd ≡ Private Limited).
3. Filter by state (10 states) and status (Active, Amalgamated, Strike Off, Under Liquidation); filters compose with search and with each other; active filters are visible and individually removable.
4. Result cards distinguish near-identical names using: current name, old name (when present), CIN, state, incorporation date, status, paid-up capital.
5. Matched field is explained ("Matched your old-name search: Everline Foods Pvt Ltd").
6. Copy-to-clipboard for CIN.

## States (explicitly judged)
- **Empty input:** guidance panel (3 ways to search + example chips) and a starter selection of companies, clearly labelled.
- **No match:** plain-language message, did-you-mean suggestions from the closest fuzzy corrections, tips (fewer words, try old name, try CIN), and one-click reset.
- **Filters exclude everything:** distinct message with "Clear filters" action.
- **Very long input (>120 chars):** warning, search continues on the opening words.
- **Too-short input (1 char / symbols only):** hint to type at least 2 characters.
- **Loading data failure:** fallback message with retry.

## Design & audience
- Audience: CAs, lawyers, business owners. Production-ready for filesure.in.
- Filesure plum-purple branding matching the reference screenshot.
- First-time clarity with zero instructions; pleasant typography, spacing, colour.
- Fully responsive: excellent on phone and laptop; touch targets ≥44px.
- Accessible: labelled controls, aria-live result counts, visible focus, status conveyed in words not colour alone, reduced-motion support.

## Delivery
- Static site deployable to any free host (GitHub Pages / Vercel / Netlify); relative asset paths.
- Public repo-ready: README with run/deploy instructions, CSV included.

## Company detail & compare (added)
7. Every result opens a detail drawer: current/former name, status with plain-language meaning and recommended action, CIN decoded segment-by-segment (listing, NIC industry/sector, state of registration, incorporation year, PTC/PLC ownership, registration number), incorporation date and age, paid-up capital, timeline, and similar names in the register.
8. Compare up to 3 companies side-by-side; only differing fields are highlighted, with a count of differing fields. Compare selection persists in the URL.
9. Detail view is deep-linkable via `?company=<CIN>`; Esc/backdrop closes drawers and returns focus to the trigger.
10. Recent searches (last 5, localStorage) appear under the search box; missing-space queries (e.g. `bluepeaktextiles`) resolve via squashed-token matching.
