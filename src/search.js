// Fuzzy company search engine — pure functions, no DOM.
// Fields searched: current name, old (former) name, company number (CIN).

export const LEGAL = new Set([
  'private', 'limited', 'pvt', 'ltd', 'pte', 'india', 'indian', 'the', 'and', 'of', 'co', 'company', 'plc', 'inc', 'llp',
]);

// Canonical expansions of common legal-suffix abbreviations so that
// "Pvt Ltd" and "Private Limited" collapse to the same tokens.
const ABBREV_MAP = [
  [/\bpvt\.?\s+ltd\.?\b/gi, 'private limited'],
  [/\bpvt\.?\s+limited\b/gi, 'private limited'],
  [/\bp\.?\s*ltd\.?\b/gi, 'private limited'],
  [/\bprivate\s+ltd\.?\b/gi, 'private limited'],
  // LLP: normalize so "LLP" searches match "Limited Liability Partnership" names and vice versa.
  [/\bllp\b/gi, 'limited liability partnership'],
  // Nidhi: common entity type in this dataset; keep as-is but also handle common abbreviation.
  [/\bnidhi\s+ltd\.?\b/gi, 'nidhi limited'],
];

export function expandAbbreviations(s) {
  let r = s || '';
  for (const [pat, rep] of ABBREV_MAP) r = r.replace(pat, rep);
  return r;
}

export function normalize(s) {
  return (s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function tokens(s) {
  const n = normalize(s);
  return n ? n.split(' ') : [];
}

export function alnumUpper(s) {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Classic Levenshtein with early length guard.
export function levenshtein(a, b) {
  if (a === b) return 0;
  const al = a.length, bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  if (Math.abs(al - bl) > 3) return Math.abs(al - bl) + 2; // cap: clearly dissimilar
  let prev = new Array(bl + 1);
  let cur = new Array(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;
  for (let i = 1; i <= al; i++) {
    cur[0] = i;
    let best = cur[0];
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < best) best = cur[j];
    }
    [prev, cur] = [cur, prev];
  }
  return prev[bl];
}

// Similarity of one query token to one target token, 0..1 (0 = no relation).
export function tokenSimilarity(q, t) {
  if (q === t) return 1;
  const minLen = Math.min(q.length, t.length);
  // Prefix relation (e.g. "bluepeaks" vs "bluepeak" handled by edit distance too)
  if (minLen >= 4 && (t.startsWith(q) || q.startsWith(t))) return 0.88;
  // Substring relation for longer tokens
  if (minLen >= 5 && (t.includes(q) || q.includes(t))) return 0.8;
  const dist = levenshtein(q, t);
  const maxLen = Math.max(q.length, t.length);
  const ratio = 1 - dist / maxLen;
  // Length-aware acceptance: short words must be closer.
  const allowed = maxLen <= 4 ? 1 : maxLen <= 7 ? 2 : 3;
  if (dist > allowed) return 0;
  return Math.max(0, ratio);
}

function isLegal(tok) {
  return LEGAL.has(tok);
}

// Score one name field against the query tokens. Returns 0..~130.
function scoreNameField(queryTokens, queryPhrase, fieldText) {
  const fieldTokens = tokens(fieldText);
  if (!fieldTokens.length || !queryTokens.length) return 0;
  const normField = normalize(fieldText);

  let weighted = 0, weightSum = 0;
  for (const qt of queryTokens) {
    const w = isLegal(qt) ? 0.25 : 1;
    let best = 0;
    for (const ft of fieldTokens) {
      const sim = tokenSimilarity(qt, ft);
      if (sim > best) best = sim;
      if (best === 1) break;
    }
    weighted += best * w;
    weightSum += w;
  }
  let score = (weighted / weightSum) * 100;

  // Phrase bonus: the whole (non-legal-stripped) query appears verbatim.
  const corePhrase = queryTokens.filter((t) => !isLegal(t)).join(' ');
  if (corePhrase && corePhrase.length >= 3 && normField.includes(corePhrase)) score += 30;
  if (queryPhrase && queryPhrase.length >= 3 && normField.includes(queryPhrase)) score += 10;
  // Field starts with the core phrase.
  if (corePhrase && normField.startsWith(corePhrase)) score += 8;
  return score;
}

export function scoreCompany(company, rawQuery) {
  // Expand abbreviations so "Pvt Ltd" and "Private Limited" score equally.
  // Also expand the company names so "LLP" in a name matches an "llp" query
  // that has been expanded to "limited liability partnership".
  const expandedQuery = expandAbbreviations(rawQuery);
  const qTokens = tokens(expandedQuery);
  const qPhrase = normalize(expandedQuery);
  const qCin = alnumUpper(rawQuery);
  const cin = alnumUpper(company.company_number);
  const expandedName = expandAbbreviations(company.name);
  const expandedOldName = company.old_name ? expandAbbreviations(company.old_name) : null;

  let best = 0;
  let matchedField = null; // 'name' | 'old_name' | 'cin'

  // CIN matching: exact > substring (partial CINs are how CAs actually search).
  if (qCin.length >= 4 && cin && /[0-9]/.test(qCin) && /[A-Z]/.test(qCin)) {
    if (cin === qCin) { best = 200; matchedField = 'cin'; }
    else if (cin.includes(qCin)) { best = 120 + qCin.length; matchedField = 'cin'; }
  } else if (qCin.length >= 6 && cin.includes(qCin)) {
    best = 120 + qCin.length; matchedField = 'cin';
  }

  const nameScore = scoreNameField(qTokens, qPhrase, expandedName);
  if (nameScore > best) { best = nameScore; matchedField = 'name'; }

  // Missing-space queries ("bluepeaktextiles", "kaveriyatradng"): compare the
  // squashed query against the squashed field. Only when the query has no
  // spaces and is long enough to be meaningful.
  if (qTokens.length === 1 && qTokens[0].length >= 8) {
    const squashedQ = qTokens[0];
    const squashField = (text) => tokens(text).filter((t) => !isLegal(t)).join('');
    const nameSquash = squashField(expandedName);
    if (nameSquash && (nameSquash.includes(squashedQ) || tokenSimilarity(squashedQ, nameSquash) >= 0.72)) {
      const s = 78;
      if (s > best) { best = s; matchedField = 'name'; }
    }
    if (expandedOldName) {
      const oldSquash = squashField(expandedOldName);
      if (oldSquash && (oldSquash.includes(squashedQ) || tokenSimilarity(squashedQ, oldSquash) >= 0.72)) {
        const s = 78;
        if (s > best) { best = s; matchedField = 'old_name'; }
      }
    }
  }

  if (expandedOldName) {
    // Old-name matches score on par with current-name matches: users searching
    // an old name should land on the company, with a clear "formerly" note.
    const oldScore = scoreNameField(qTokens, qPhrase, expandedOldName);
    if (oldScore > best) { best = oldScore; matchedField = 'old_name'; }
  }

  return { score: best, matchedField };
}

// Minimum score for a result to count as a match. Calibrated so a single
// well-spelled distinctive token (sim=1 on 1 of 1 weighted tokens => 100)
// always passes, and a 1-typo token (~0.85) passes, while incidental legal
// suffix overlap alone does not.
export const MATCH_THRESHOLD = 45;

export function searchCompanies(companies, rawQuery) {
  const q = (rawQuery || '').trim();
  if (!q) return [];
  const results = [];
  for (const c of companies) {
    const { score, matchedField } = scoreCompany(c, q);
    if (score >= MATCH_THRESHOLD) results.push({ company: c, score, matchedField });
  }
  // Relevance first; Active breaks ties (users usually want the live entity),
  // then name for determinism.
  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const actA = a.company.status === 'Active' ? 0 : 1;
    const actB = b.company.status === 'Active' ? 0 : 1;
    if (actA !== actB) return actA - actB;
    return a.company.name.localeCompare(b.company.name);
  });
  return results;
}

// Vocabulary of distinctive (non-legal) name tokens for "did you mean".
export function buildVocabulary(companies) {
  const vocab = new Set();
  for (const c of companies) {
    for (const t of tokens(c.name)) if (!isLegal(t) && t.length >= 3) vocab.add(t);
    if (c.old_name) for (const t of tokens(c.old_name)) if (!isLegal(t) && t.length >= 3) vocab.add(t);
  }
  return [...vocab];
}

export function suggestCorrections(companies, rawQuery, vocab) {
  const qTokens = tokens(rawQuery).filter((t) => !isLegal(t) && t.length >= 3);
  if (!qTokens.length) return [];
  const vocabSet = new Set(vocab || buildVocabulary(companies));
  const suggestions = [];
  for (const qt of qTokens) {
    if (vocabSet.has(qt)) continue; // spelled as-is somewhere in the register
    let bestTok = null, bestSim = 0;
    for (const vt of vocabSet) {
      const sim = tokenSimilarity(qt, vt);
      if (sim > bestSim) { bestSim = sim; bestTok = vt; }
    }
    if (bestTok && bestSim >= 0.7) {
      const corrected = normalize(rawQuery).replace(new RegExp(`\\b${qt}\\b`, 'g'), bestTok);
      suggestions.push({ from: qt, to: bestTok, query: corrected });
    }
  }
  return suggestions.slice(0, 3);
}

// Closest companies by token similarity, used only to populate the
// "closest matches" section of the no-results state.
export function closestCompanies(companies, rawQuery, limit = 3) {
  const scored = [];
  for (const c of companies) {
    const { score } = scoreCompany(c, rawQuery);
    if (score > 0) scored.push({ company: c, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
