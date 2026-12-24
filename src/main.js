import './styles.css';
import companies from './companies.json';
import {
  searchCompanies, suggestCorrections, closestCompanies, buildVocabulary,
  normalize, tokens, tokenSimilarity, alnumUpper, LEGAL, expandAbbreviations,
} from './search.js';
import { parseCin, STATUS_INFO, ageYears } from './cin.js';

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatINR(n) {
  const v = Number(n) || 0;
  if (v >= 1e7) return `₹${trimNum(v / 1e7)} Cr`;
  if (v >= 1e5) return `₹${trimNum(v / 1e5)} Lakh`;
  if (v >= 1e3) return `₹${trimNum(v / 1e3)}k`;
  return `₹${v}`;
}
function trimNum(x) {
  const s = (Math.round(x * 100) / 100).toString();
  return s;
}
function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Highlight matched fragments: exact substring first, then fuzzy per-token.
function highlight(text, rawQuery) {
  if (!rawQuery || !text) return esc(text);
  const qNorm = normalize(rawQuery);
  const core = tokens(rawQuery).filter((t) => !LEGAL.has(t)).join(' ');
  const lower = text.toLowerCase();
  // Whole-phrase substring (case-insensitive on original text)
  const phrase = core.length >= 3 ? core : qNorm;
  if (phrase && phrase.length >= 3) {
    const idx = lower.indexOf(phrase);
    if (idx >= 0) {
      return esc(text.slice(0, idx)) + '<mark>' + esc(text.slice(idx, idx + phrase.length)) + '</mark>' + esc(text.slice(idx + phrase.length));
    }
  }
  // Per-token fuzzy highlight
  const qTokens = tokens(rawQuery).filter((t) => t.length >= 3);
  if (!qTokens.length) return esc(text);
  return text.split(/(\s+)/).map((part) => {
    if (!part.trim()) return esc(part);
    const clean = normalize(part);
    const hit = qTokens.some((qt) => tokenSimilarity(qt, clean) >= 0.7);
    return hit ? '<mark>' + esc(part) + '</mark>' : esc(part);
  }).join('');
}

// ---------- state ----------
const PAGE_SIZE = 24;
const state = {
  query: '',
  selectedState: 'All',
  selectedStatus: 'All',
  sort: 'relevance',
  visibleCount: PAGE_SIZE,
  detailCin: null,
  compareCins: [],
};

const STATES = ['All', ...new Set(companies.map((c) => c.state))].sort((a, b) => (a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b)));
const STATUSES = ['All', 'Active', 'Amalgamated', 'Strike Off', 'Under Liquidation'];
const vocab = buildVocabulary(companies);

const input = $('#search-input');
const searchBox = $('#search-box');
const clearBtn = $('#clear-search');
const statePillsEl = $('#state-pills');
const statusPillsEl = $('#status-pills');
const activeFiltersEl = $('#active-filters');
const resultsGrid = $('#results-grid');
const guidanceEl = $('#guidance-panel');
const noResultsEl = $('#no-results');
const countEl = $('#search-count');
const headingEl = $('#results-heading');
const showMoreWrap = $('#show-more-wrap');
const showMoreBtn = $('#show-more-btn');
const showMoreNote = $('#show-more-note');
const longWarn = $('#long-query-warning');
const longWarnText = $('#long-query-text');
const sortSelect = $('#sort-select');
const toast = $('#toast');
let toastTimer = null;
const drawerEl = $('#detail-drawer');
const drawerBackdrop = $('#drawer-backdrop');
const detailBody = $('#detail-body');
const compareTray = $('#compare-tray');
const compareTrayTitle = $('#compare-tray-title');
const compareTraySub = $('#compare-tray-sub');
const compareOpenBtn = $('#compare-open-btn');
const compareDrawer = $('#compare-drawer');
const compareBackdrop = $('#compare-backdrop');
const compareBody = $('#compare-body');
const heroEl = document.querySelector('.hero');
let lastFocusedTrigger = null;

function showToast(msg) {
  toast.textContent = msg;
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => { toast.hidden = true; }, 220);
  }, 1800);
}

// ---------- URL sync ----------
function readUrl() {
  const p = new URLSearchParams(location.search);
  state.query = p.get('q') || '';
  const s = p.get('state');
  if (s && STATES.includes(s)) state.selectedState = s;
  const st = p.get('status');
  if (st && STATUSES.includes(st)) state.selectedStatus = st;
  const sort = p.get('sort');
  const VALID_SORTS = ['relevance', 'name', 'newest', 'oldest', 'capital'];
  if (sort && VALID_SORTS.includes(sort)) state.sort = sort;
  else state.sort = 'relevance';
  const company = p.get('company');
  if (company && companies.some((c) => c.company_number === company)) state.detailCin = company;
  const cmp = p.get('compare');
  if (cmp) {
    const list = cmp.split(',').filter((cin) => companies.some((c) => c.company_number === cin));
    state.compareCins = [...new Set(list)].slice(0, 3);
  }
}
function writeUrl(push = false) {
  const p = new URLSearchParams();
  if (state.query) p.set('q', state.query);
  if (state.selectedState !== 'All') p.set('state', state.selectedState);
  if (state.selectedStatus !== 'All') p.set('status', state.selectedStatus);
  if (state.sort !== 'relevance') p.set('sort', state.sort);
  if (state.detailCin) p.set('company', state.detailCin);
  if (state.compareCins.length) p.set('compare', state.compareCins.join(','));
  const qs = p.toString();
  const url = qs ? `${location.pathname}?${qs}` : location.pathname;
  if (push) {
    history.pushState(null, '', url);
  } else {
    history.replaceState(null, '', url);
  }
}

// ---------- filtering pipeline ----------
function queryMatches() {
  const q = state.query.trim();
  if (!q) return null; // null = no query
  return searchCompanies(companies, q);
}

function applyFilters(list) {
  return list.filter((c) => {
    if (state.selectedState !== 'All' && c.state !== state.selectedState) return false;
    if (state.selectedStatus !== 'All' && c.status !== state.selectedStatus) return false;
    return true;
  });
}

function sortList(list) {
  const arr = [...list];
  switch (state.sort) {
    case 'name': arr.sort((a, b) => a.company.name.localeCompare(b.company.name)); break;
    case 'newest': arr.sort((a, b) => String(b.company.incorporated).localeCompare(String(a.company.incorporated))); break;
    case 'oldest': arr.sort((a, b) => String(a.company.incorporated).localeCompare(String(b.company.incorporated))); break;
    case 'capital': arr.sort((a, b) => (Number(b.company.paid_up_capital_inr) || 0) - (Number(a.company.paid_up_capital_inr) || 0)); break;
    default: break; // relevance: already ordered
  }
  return arr;
}

function facetCounts(baseList) {
  const byState = new Map(STATES.map((s) => [s, 0]));
  const byStatus = new Map(STATUSES.map((s) => [s, 0]));
  for (const item of baseList) {
    const c = item.company || item;
    byState.set('All', (byState.get('All') || 0) + 1);
    byState.set(c.state, (byState.get(c.state) || 0) + 1);
    byStatus.set('All', (byStatus.get('All') || 0) + 1);
    byStatus.set(c.status, (byStatus.get(c.status) || 0) + 1);
  }
  return { byState, byStatus };
}

// ---------- rendering ----------
function statusClass(status) {
  switch (status) {
    case 'Active': return 'status-active';
    case 'Amalgamated': return 'status-amalgamated';
    case 'Strike Off': return 'status-strikeoff';
    case 'Under Liquidation': return 'status-liquidation';
    default: return '';
  }
}

function matchNoteFor(item) {
  const { company: c, matchedField } = item;
  const q = state.query.trim();
  if (!q) return '';
  if (matchedField === 'cin') {
    return `<div class="match-note"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 12h16M4 12l5-5M4 12l5 5"/></svg><span>Matched by company number <span class="mono">${esc(c.company_number)}</span>.</span></div>`;
  }
  if (matchedField === 'old_name' && c.old_name) {
    return `<div class="match-note"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg><span>Found by its old name <span class="mono">${esc(c.old_name)}</span> &mdash; now registered as shown above.</span></div>`;
  }
  return '';
}

function cardHTML(item, index) {
  const c = item.company || item;
  const q = state.query.trim();
  const matchedOld = item.matchedField === 'old_name' && c.old_name;
  const nameHTML = q ? highlight(c.name, q) : esc(c.name);
  const former = c.old_name
    ? `<p class="former-name${matchedOld ? ' is-matched' : ''}"><span class="former-label">Formerly:</span> ${q ? highlight(c.old_name, q) : esc(c.old_name)}</p>`
    : '';
  return `<article class="company-card" style="animation-delay:${Math.min(index * 25, 300)}ms">
    <div class="card-top">
      <span class="status-pill ${statusClass(c.status)}"><span class="status-dot" aria-hidden="true"></span>${esc(c.status)}</span>
      <span class="card-state"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>${esc(c.state)}</span>
    </div>
    <h3 class="company-name is-clickable" data-view="${esc(c.company_number)}" title="View company detail">${nameHTML}</h3>
    ${former}
    <dl class="card-meta">
      <div><dt>Company number</dt><dd><span class="cin-row"><span class="cin-chip">${esc(c.company_number)}</span><button type="button" class="copy-btn" data-copy="${esc(c.company_number)}" aria-label="Copy company number ${esc(c.company_number)}">Copy</button></span></dd></div>
      <div><dt>Incorporated</dt><dd>${esc(formatDate(c.incorporated))}</dd></div>
      <div><dt>Paid-up capital</dt><dd>${esc(formatINR(c.paid_up_capital_inr))}</dd></div>
      <div><dt>State</dt><dd>${esc(c.state)}</dd></div>
    </dl>
    ${matchNoteFor(item)}
    <div class="card-actions">
      <button type="button" class="card-action-btn primary" data-view="${esc(c.company_number)}">View details</button>
      <button type="button" class="card-action-btn${state.compareCins.includes(c.company_number) ? ' is-in-compare' : ''}" data-compare-toggle="${esc(c.company_number)}" aria-pressed="${state.compareCins.includes(c.company_number)}">${state.compareCins.includes(c.company_number) ? '✓ In compare' : '＋ Compare'}</button>
    </div>
  </article>`;
}


// ---------- company detail ----------
function companyByCin(cin) {
  return companies.find((c) => c.company_number === cin) || null;
}

function similarCompanies(company, limit = 4) {
  const scored = [];
  for (const c of companies) {
    if (c.company_number === company.company_number) continue;
    // Share the distinctive first token of the name (near-twin families).
    const a = tokens(company.name).filter((t) => !LEGAL.has(t))[0];
    const b = tokens(c.name).filter((t) => !LEGAL.has(t))[0];
    const nameHit = a && b && tokenSimilarity(a, b) >= 0.75;
    const oldHit = c.old_name && tokens(company.name).some((t) => !LEGAL.has(t) && tokens(c.old_name).includes(t));
    if (nameHit || oldHit) scored.push(c);
  }
  return scored.slice(0, limit);
}

function detailHTML(c) {
  const cin = parseCin(c.company_number);
  const status = STATUS_INFO[c.status] || { label: c.status, meaning: '', action: '' };
  const age = ageYears(c.incorporated);
  const similar = similarCompanies(c);
  const inCompare = state.compareCins.includes(c.company_number);
  const segments = cin ? cin.segments.map((seg) => `
    <div class="cin-segment"><span class="seg-value">${esc(seg.value)}</span><span class="seg-label">${esc(seg.label)}</span><span class="seg-detail">${esc(seg.detail)}</span></div>`).join('') : '';

  const timeline = [
    { title: `Incorporated · ${formatDate(c.incorporated)}`, sub: age !== null ? `${age} year${age === 1 ? '' : 's'} old · ${cin ? cin.stateName || c.state : c.state}` : c.state },
    ...(c.old_name ? [{ title: 'Formerly known as', sub: c.old_name }] : []),
    { title: `Status: ${c.status}`, sub: status.meaning },
  ].map((t, i, arr) => `
    <div class="timeline-item">
      <div class="timeline-rail"><span class="timeline-dot"></span>${i < arr.length - 1 ? '<span class="timeline-line"></span>' : ''}</div>
      <div class="timeline-body"><strong>${esc(t.title)}</strong><span>${esc(t.sub)}</span></div>
    </div>`).join('');

  const similarHTML = similar.length ? `
    <div class="detail-section">
      <h4>Similar names in the register</h4>
      <div class="similar-list">
        ${similar.map((sc) => `<button type="button" class="similar-item" data-view="${esc(sc.company_number)}"><span><span class="s-name">${esc(sc.name)}</span><span class="s-sub">${esc(sc.company_number)} · ${esc(sc.state)} · ${esc(sc.status)}</span></span><span aria-hidden="true">→</span></button>`).join('')}
      </div>
    </div>` : '';

  return `
    <h3 class="detail-name" id="detail-title">${esc(c.name)}</h3>
    ${c.old_name ? `<p class="detail-former">Formerly <strong>${esc(c.old_name)}</strong></p>` : ''}
    <div class="detail-meta-row">
      <span class="status-pill ${statusClass(c.status)}"><span class="status-dot" aria-hidden="true"></span>${esc(c.status)}</span>
      <span class="cin-chip">${esc(c.company_number)}</span>
      <button type="button" class="copy-btn" data-copy="${esc(c.company_number)}">Copy CIN</button>
    </div>

    <div class="detail-section">
      <h4>At a glance</h4>
      <dl class="detail-grid">
        <div><dt>Company number (CIN)</dt><dd>${esc(c.company_number)}</dd></div>
        <div><dt>State of registration</dt><dd>${esc(c.state)}</dd></div>
        <div><dt>Incorporated</dt><dd>${esc(formatDate(c.incorporated))}${age !== null ? ` <span style="color:var(--ink-3);font-weight:500">(${age} yrs)</span>` : ''}</dd></div>
        <div><dt>Paid-up capital</dt><dd>${esc(formatINR(c.paid_up_capital_inr))} <span style="color:var(--ink-3);font-weight:500">(${esc(Number(c.paid_up_capital_inr).toLocaleString('en-IN'))})</span></dd></div>
        <div><dt>Company type</dt><dd>${esc(cin ? cin.ownershipLabel : '—')}</dd></div>
        <div><dt>Listing</dt><dd>${esc(cin ? cin.listingLabel : '—')}</dd></div>
        <div><dt>Sector (NIC)</dt><dd>${esc(cin && cin.sector ? cin.sector : '—')}</dd></div>
        <div><dt>Status</dt><dd>${esc(c.status)}</dd></div>
      </dl>
    </div>

    <div class="detail-section">
      <h4>What “${esc(c.status)}” means</h4>
      <div class="status-explainer ${statusClass(c.status)}">
        <strong>${esc(status.label)}</strong>
        <p>${esc(status.meaning)}</p>
        <p class="status-action">${esc(status.action)}</p>
      </div>
    </div>

    ${cin ? `<div class="detail-section">
      <h4>Reading the company number</h4>
      <div class="cin-decoder">${segments}</div>
      <p class="cin-raw">${esc(c.company_number)} — every character is accounted for above.</p>
    </div>` : ''}

    <div class="detail-section">
      <h4>Timeline</h4>
      <div class="timeline">${timeline}</div>
    </div>

    ${similarHTML}

    <div class="detail-actions">
      <button type="button" class="btn-primary" data-copy="${esc(c.company_number)}">Copy company number</button>
      <button type="button" class="btn-secondary" data-compare-toggle="${esc(c.company_number)}">${inCompare ? '✓ In compare — tap to remove' : 'Add to compare'}</button>
    </div>`;
}

function openDetail(cin, triggerEl) {
  const c = companyByCin(cin);
  if (!c) return;
  lastFocusedTrigger = triggerEl || document.activeElement;
  state.detailCin = cin;
  detailBody.innerHTML = detailHTML(c);
  drawerEl.hidden = false;
  drawerBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  writeUrl(true);
  trapFocus(drawerEl);
  $('#drawer-close').focus();
}

function closeDetail(restoreFocus = true) {
  state.detailCin = null;
  drawerEl.hidden = true;
  drawerBackdrop.hidden = true;
  document.body.style.overflow = '';
  releaseFocusTrap();
  writeUrl(true);
  if (restoreFocus && lastFocusedTrigger && document.contains(lastFocusedTrigger)) {
    lastFocusedTrigger.focus();
  }
}

// ---------- compare ----------
function toggleCompare(cin) {
  const i = state.compareCins.indexOf(cin);
  if (i >= 0) {
    state.compareCins.splice(i, 1);
  } else {
    if (state.compareCins.length >= 3) {
      showToast('Compare holds up to 3 companies — remove one first.');
      return;
    }
    state.compareCins.push(cin);
  }
  writeUrl();
  renderCompareTray();
  render();
  // Update drawer button if it's currently showing this company
  if (state.detailCin === cin && !drawerEl.hidden) {
    const drawerBtn = drawerEl.querySelector(`[data-compare-toggle="${CSS.escape(cin)}"]`);
    if (drawerBtn) {
      const inCompare = state.compareCins.includes(cin);
      drawerBtn.textContent = inCompare ? '✓ In compare — tap to remove' : 'Add to compare';
    }
  }
}

function renderCompareTray() {
  const n = state.compareCins.length;
  if (n === 0) {
    compareTray.hidden = true;
    document.body.classList.remove('has-compare-tray');
    return;
  }
  compareTray.hidden = false;
  document.body.classList.add('has-compare-tray');
  const names = state.compareCins.map((cin) => (companyByCin(cin) || {}).name || cin);
  compareTrayTitle.textContent = n === 1 ? `1 company selected — ${names[0]}` : `${n} companies selected`;
  compareTraySub.textContent = n === 1
    ? 'Add one more to compare side-by-side.'
    : 'Fields that differ are highlighted so near-twins are easy to tell apart.';
  compareOpenBtn.disabled = n < 2;
}

function compareRows(list) {
  const rows = [
    { label: 'Company number', get: (c) => c.company_number },
    { label: 'Current name', get: (c) => c.name },
    { label: 'Former name', get: (c) => c.old_name || '—' },
    { label: 'Status', get: (c) => c.status },
    { label: 'State', get: (c) => c.state },
    { label: 'Incorporated', get: (c) => formatDate(c.incorporated) },
    { label: 'Age', get: (c) => { const a = ageYears(c.incorporated); return a === null ? '—' : `${a} years`; } },
    { label: 'Paid-up capital', get: (c) => `${formatINR(c.paid_up_capital_inr)} (${Number(c.paid_up_capital_inr).toLocaleString('en-IN')})` },
    { label: 'Company type', get: (c) => { const p = parseCin(c.company_number); return p ? p.ownershipLabel : '—'; } },
    { label: 'Listing', get: (c) => { const p = parseCin(c.company_number); return p ? p.listingLabel : '—'; } },
    { label: 'Sector (NIC)', get: (c) => { const p = parseCin(c.company_number); return p && p.sector ? p.sector : '—'; } },
    { label: 'Industry code', get: (c) => { const p = parseCin(c.company_number); return p ? p.industryCode : '—'; } },
    { label: 'Registration no.', get: (c) => { const p = parseCin(c.company_number); return p ? p.regNumber : '—'; } },
  ];
  return rows.map((row) => {
    const values = list.map((c) => row.get(c));
    const allSame = values.every((v) => v === values[0]);
    return { ...row, values, allSame };
  });
}

let lastFocusedComparetrigger = null;

function openCompare(triggerEl) {
  const list = state.compareCins.map(companyByCin).filter(Boolean);
  if (list.length < 2) return;
  lastFocusedComparetrigger = triggerEl || document.activeElement;
  const rows = compareRows(list);
  const diffCount = rows.filter((r) => !r.allSame).length;
  compareBody.innerHTML = `
    <p class="compare-note">${list.length} companies compared. <strong>${diffCount} field${diffCount === 1 ? '' : 's'} differ</strong> — highlighted below. Everything else is identical.</p>
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead><tr><th scope="col">Field</th>${list.map((c) => `<th scope="col">${esc(c.name)}<br><span class="cin-chip" style="margin-top:6px;display:inline-block">${esc(c.company_number)}</span></th>`).join('')}</tr></thead>
        <tbody>
          ${rows.map((r) => `<tr><th scope="row">${esc(r.label)}${r.allSame ? '' : '<span class="compare-diff-badge">Differs</span>'}</th>${r.values.map((v) => `<td class="${r.allSame ? 'is-same' : 'is-diff'}">${esc(v)}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="detail-actions" style="margin-top:18px">
      ${list.map((c) => `<button type="button" class="btn-secondary" data-view="${esc(c.company_number)}">View ${esc(c.name.split(' ')[0])} detail</button>`).join('')}
    </div>`;
  compareDrawer.hidden = false;
  compareBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  trapFocus(compareDrawer);
  $('#compare-close').focus();
}

function closeCompare() {
  compareDrawer.hidden = true;
  compareBackdrop.hidden = true;
  if (drawerEl.hidden) document.body.style.overflow = '';
  releaseFocusTrap();
  // Re-trap the detail drawer if it's still open (singleton trap was released by openCompare).
  if (!drawerEl.hidden) trapFocus(drawerEl);
  if (lastFocusedComparetrigger && document.contains(lastFocusedComparetrigger)) {
    lastFocusedComparetrigger.focus();
  }
}

// ---------- recent searches ----------
const RECENT_KEY = 'filesure-recent-searches';
function loadRecents() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string').slice(0, 5) : [];
  } catch { return []; }
}
function saveRecent(q) {
  const clean = (q || '').trim();
  if (clean.length < 2) return;
  try {
    const list = [clean, ...loadRecents().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch { /* private mode — ignore */ }
}
function renderRecents() {
  const existing = heroEl.querySelector('.recent-wrap');
  if (existing) existing.remove();
  const recents = loadRecents();
  if (!recents.length) return;
  const wrap = document.createElement('div');
  wrap.className = 'recent-wrap';
  wrap.innerHTML = `<p class="recent-label">Recent searches</p><div class="recent-row">${recents.map((r) => `<button type="button" class="recent-chip" data-recent="${esc(r)}">${esc(r)}</button>`).join('')}</div>`;
  heroEl.querySelector('.examples').after(wrap);
}

function renderPills() {
  const base = queryMatches(); // null when no query
  const baseCompanies = base ? base.map((r) => r.company) : companies;

  // State pill counts: apply the current status filter but not the state filter.
  const forStateCounts = state.selectedStatus !== 'All'
    ? baseCompanies.filter((c) => c.status === state.selectedStatus)
    : baseCompanies;
  // Status pill counts: apply the current state filter but not the status filter.
  const forStatusCounts = state.selectedState !== 'All'
    ? baseCompanies.filter((c) => c.state === state.selectedState)
    : baseCompanies;

  const { byState } = facetCounts(forStateCounts.map((company) => ({ company })));
  const { byStatus } = facetCounts(forStatusCounts.map((company) => ({ company })));

  statePillsEl.innerHTML = STATES.map((s) => {
    const n = byState.get(s) || 0;
    const active = state.selectedState === s;
    return `<button type="button" class="pill${active ? ' is-active' : ''}${!active && n === 0 ? ' is-empty' : ''}" data-state="${esc(s)}" aria-pressed="${active}">${esc(s)} <span class="pill-count">${n}</span></button>`;
  }).join('');

  statusPillsEl.innerHTML = STATUSES.map((s) => {
    const n = byStatus.get(s) || 0;
    const active = state.selectedStatus === s;
    return `<button type="button" class="pill${active ? ' is-active' : ''}${!active && n === 0 ? ' is-empty' : ''}" data-status="${esc(s)}" aria-pressed="${active}">${esc(s)} <span class="pill-count">${n}</span></button>`;
  }).join('');

  // Active filter chips
  const chips = [];
  if (state.selectedState !== 'All') chips.push(`<span class="active-chip">State: ${esc(state.selectedState)}<button type="button" data-clear="state" aria-label="Remove state filter ${esc(state.selectedState)}"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg></button></span>`);
  if (state.selectedStatus !== 'All') chips.push(`<span class="active-chip">Status: ${esc(state.selectedStatus)}<button type="button" data-clear="status" aria-label="Remove status filter ${esc(state.selectedStatus)}"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg></button></span>`);
  if (chips.length) {
    activeFiltersEl.hidden = false;
    activeFiltersEl.innerHTML = `<span class="active-filters-label">Filtered by</span>${chips.join('')}<button type="button" class="clear-all-btn" data-clear="all">Clear all filters</button>`;
  } else {
    activeFiltersEl.hidden = true;
    activeFiltersEl.innerHTML = '';
  }
}

function renderGuidance() {
  guidanceEl.innerHTML = `
    <div class="guidance">
      <h3>Start with any fragment you remember</h3>
      <p>No exact spelling needed &mdash; and no instructions to learn. Pick a way in, or just start typing above.</p>
      <div class="guidance-grid">
        <button type="button" class="guidance-card" data-guidance-example="bluepeaks">
          <span class="g-icon" aria-hidden="true">Aa</span>
          <h4>Search a name, typos included</h4>
          <p>Try a misspelling like &ldquo;bluepeaks&rdquo; &mdash; near matches are ranked first and highlighted.</p>
          <span class="g-action">Try &ldquo;bluepeaks&rdquo; &rarr;</span>
        </button>
        <button type="button" class="guidance-card" data-guidance-example="Everline Foods">
          <span class="g-icon" aria-hidden="true">↩</span>
          <h4>Search an old name</h4>
          <p>&ldquo;Everline Foods&rdquo; is a former name &mdash; you&rsquo;ll land on the company under its current name.</p>
          <span class="g-action">Try &ldquo;Everline Foods&rdquo; &rarr;</span>
        </button>
        <button type="button" class="guidance-card" data-guidance-example="U91543WB1991">
          <span class="g-icon" aria-hidden="true">#</span>
          <h4>Search a company number</h4>
          <p>Full or partial CINs work. Even the first nine characters are enough to pinpoint one company.</p>
          <span class="g-action">Try U91543WB1991 &rarr;</span>
        </button>
      </div>
    </div>`;
}

function renderStarter() {
  // A small, clearly-labelled starter selection when idle.
  const starter = [];
  // One former-name company, one Active, assorted states — deterministic picks.
  const former = companies.find((c) => c.old_name);
  if (former) starter.push({ company: former, matchedField: null, score: 0 });
  const activeKA = companies.find((c) => c.status === 'Active' && c.state === 'Karnataka' && !starter.some((s) => s.company === c));
  if (activeKA) starter.push({ company: activeKA, matchedField: null, score: 0 });
  const activeMH = companies.find((c) => c.status === 'Active' && c.state === 'Maharashtra' && !starter.some((s) => s.company === c));
  if (activeMH) starter.push({ company: activeMH, matchedField: null, score: 0 });
  return starter;
}

function render() {
  renderPills();
  const qRaw = state.query;
  const q = qRaw.trim();

  // Long-query warning (>120 chars)
  if (qRaw.length > 120) {
    longWarn.hidden = false;
    longWarnText.innerHTML = `You typed ${qRaw.length} characters &mdash; that&rsquo;s unusually long. Try a shorter name or company number for sharper results.`;
    searchBox.classList.add('is-invalid');
  } else {
    longWarn.hidden = true;
    searchBox.classList.remove('is-invalid');
  }

  clearBtn.hidden = !qRaw;

  // Minimum length hint (< 2 chars)
  if (q.length === 1) {
    headingEl.textContent = 'Type at least 2 characters';
    countEl.textContent = '';
    guidanceEl.innerHTML = '';
    resultsGrid.innerHTML = '';
    noResultsEl.innerHTML = `<div class="no-results"><p>Type at least 2 characters to search.</p></div>`;
    showMoreWrap.hidden = true;
    return;
  }

  // --- Idle state (no query, no filters) ---
  if (!q && state.selectedState === 'All' && state.selectedStatus === 'All') {
    headingEl.textContent = 'Browse companies';
    countEl.textContent = `${companies.length} companies · 10 states`;
    renderGuidance();
    const starter = renderStarter();
    guidanceEl.innerHTML += `<p class="starter-label">A few to get oriented</p>`;
    resultsGrid.innerHTML = starter.map((item, i) => cardHTML(item, i)).join('');
    noResultsEl.innerHTML = '';
    showMoreWrap.hidden = true;
    return;
  }

  guidanceEl.innerHTML = '';

  // --- Query + filters pipeline ---
  let base;
  if (!q) {
    base = companies.map((company) => ({ company, score: 0, matchedField: null }));
  } else {
    base = queryMatches() || [];
  }
  const baseMatchCount = base.length;
  const filtered = applyFilters(base.map((r) => r.company)).map((company) => {
    const found = base.find((r) => r.company === company);
    return found || { company, score: 0, matchedField: null };
  });
  const sorted = sortList(filtered);

  const hasFilters = state.selectedState !== 'All' || state.selectedStatus !== 'All';
  const hasQuery = q.length > 0;

  if (sorted.length === 0) {
    resultsGrid.innerHTML = '';
    showMoreWrap.hidden = true;
    headingEl.textContent = hasQuery ? 'No matches' : 'No companies match these filters';
    countEl.textContent = '0 results';

    const suggestions = hasQuery ? suggestCorrections(companies, q, vocab) : [];
    const closest = hasQuery ? closestCompanies(companies, q, 3) : [];
    const noQueryButFiltered = !hasQuery && hasFilters;

    // Determine if the query alone would have returned results (filters are the culprit)
    const filtersHidingResults = hasQuery && hasFilters && baseMatchCount > 0 && filtered.length === 0;

    let didYouMean = '';
    if (suggestions.length) {
      didYouMean = `<div class="did-you-mean" role="group" aria-label="Did you mean">
        <span class="did-you-mean-label">Did you mean</span>
        ${suggestions.map((s) => `<button type="button" class="suggestion-chip" data-suggestion="${esc(s.query)}">${esc(s.query)}</button>`).join('')}
      </div>`;
    }

    let closestHTML = '';
    if (closest.length && !noQueryButFiltered) {
      closestHTML = `<div class="closest-wrap"><h4>Closest in the register</h4>
        ${closest.map((c) => `<button type="button" class="closest-item" data-closest-cin="${esc(c.company.company_number)}" data-closest-name="${esc(c.company.name)}">
          <span><span class="c-name">${esc(c.company.name)}</span><span class="c-sub">${esc(c.company.company_number)} · ${esc(c.company.state)} · ${esc(c.company.status)}</span></span>
          <span aria-hidden="true">→</span>
        </button>`).join('')}
      </div>`;
    }

    const headingText = noQueryButFiltered
      ? 'Nothing matches those filters'
      : filtersHidingResults
        ? 'No matches with current filters'
        : `No matches for "${esc(q)}"`;
    const bodyText = noQueryButFiltered
      ? 'No companies in this register sit in that combination. Try widening one filter &mdash; or clear them both to browse everything.'
      : filtersHidingResults
        ? `Found ${baseMatchCount} ${baseMatchCount === 1 ? 'company' : 'companies'} for &ldquo;${esc(q)}&rdquo; but none pass your active filters. Try clearing the state or status filter.`
        : 'Check the spelling, or try fewer words. An old name or a few characters of the company number often works when the full name doesn&rsquo;t.';
    noResultsEl.innerHTML = `<div class="no-results">
      <div class="no-results-art" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/><line x1="8.5" y1="11" x2="13.5" y2="11"/></svg>
      </div>
      <h3>${headingText}</h3>
      <p>${bodyText}</p>
      ${didYouMean}
      ${closestHTML}
      <div class="tips">
        <h4>What to try next</h4>
        <ul>
          <li>Use fewer words &mdash; distinctive words only, e.g. <strong>Bluepeak</strong> instead of the full legal name.</li>
          <li>Try the <strong>old name</strong> if the company traded under a different name before.</li>
          <li>Try part of the <strong>company number</strong>, like <span class="mono">U91543WB</span>.</li>
          ${hasFilters ? '<li>Or clear the state/status filters above to widen the search.</li>' : ''}
        </ul>
      </div>
      <button type="button" class="btn-primary" data-reset>Clear search &amp; filters</button>
    </div>`;
    return;
  }

  noResultsEl.innerHTML = '';
  headingEl.textContent = hasQuery ? `Results for “${q}”` : 'Companies';
  const noun = sorted.length === 1 ? 'company' : 'companies';
  countEl.textContent = hasQuery
    ? `${sorted.length} ${noun} found`
    : `${sorted.length} ${noun}`;

  const visible = sorted.slice(0, state.visibleCount);
  resultsGrid.innerHTML = visible.map((item, i) => cardHTML(item, i)).join('');

  if (sorted.length > state.visibleCount) {
    showMoreWrap.hidden = false;
    const remaining = sorted.length - state.visibleCount;
    showMoreBtn.textContent = `Show ${Math.min(PAGE_SIZE, remaining)} more`;
    showMoreNote.textContent = `Showing ${visible.length} of ${sorted.length} — refine your search or filters to narrow it down.`;
  } else {
    showMoreWrap.hidden = true;
  }
}

// ---------- focus trap ----------
let _trapEl = null;
let _trapHandler = null;

function trapFocus(el) {
  releaseFocusTrap();
  _trapEl = el;
  const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  _trapHandler = (e) => {
    if (e.key !== 'Tab') return;
    const nodes = [...el.querySelectorAll(focusable)].filter((n) => !n.closest('[hidden]'));
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', _trapHandler);
}

function releaseFocusTrap() {
  if (_trapHandler) document.removeEventListener('keydown', _trapHandler);
  _trapEl = null;
  _trapHandler = null;
}

// ---------- events ----------
let debounce = null;
input.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    const prev = state.query;
    state.query = input.value;
    state.visibleCount = PAGE_SIZE;
    // Push a new history entry when the query changes meaningfully
    writeUrl(state.query !== prev && state.query.length >= 2);
    render();
  }, 120);
});

$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  saveRecent(input.value);
  renderRecents();
  state.query = input.value;
  state.visibleCount = PAGE_SIZE;
  writeUrl(true);
  render();
  headingEl.focus({ preventScroll: true });
  document.querySelector('.results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

clearBtn.addEventListener('click', () => {
  input.value = '';
  state.query = '';
  state.visibleCount = PAGE_SIZE;
  writeUrl();
  render();
  input.focus();
});

document.addEventListener('click', (e) => {
  const t = e.target;
  const viewBtn = t.closest('[data-view]');
  if (viewBtn) {
    // From compare drawer, close it first so detail stacks cleanly
    if (!compareDrawer.hidden) closeCompare();
    openDetail(viewBtn.dataset.view, viewBtn);
    return;
  }
  const cmpToggle = t.closest('[data-compare-toggle]');
  if (cmpToggle) {
    toggleCompare(cmpToggle.dataset.compareToggle);
    return;
  }
  const recentBtn = t.closest('[data-recent]');
  if (recentBtn) {
    input.value = recentBtn.dataset.recent;
    state.query = recentBtn.dataset.recent;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    input.focus();
    document.querySelector('.results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const closestBtn = t.closest('[data-closest-cin]');
  if (closestBtn) {
    input.value = closestBtn.dataset.closestCin;
    state.query = closestBtn.dataset.closestCin;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    return;
  }
  const pillState = t.closest('[data-state]');
  if (pillState) {
    state.selectedState = pillState.dataset.state;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    return;
  }
  const pillStatus = t.closest('[data-status]');
  if (pillStatus) {
    state.selectedStatus = pillStatus.dataset.status;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    return;
  }
  const clearTarget = t.closest('[data-clear]');
  if (clearTarget) {
    if (clearTarget.dataset.clear === 'state') state.selectedState = 'All';
    if (clearTarget.dataset.clear === 'status') state.selectedStatus = 'All';
    if (clearTarget.dataset.clear === 'all') { state.selectedState = 'All'; state.selectedStatus = 'All'; }
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    return;
  }
  const example = t.closest('[data-example]');
  if (example) {
    input.value = example.dataset.example;
    saveRecent(example.dataset.example); renderRecents(); state.query = example.dataset.example;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    input.focus();
    document.querySelector('.results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const guidanceExample = t.closest('[data-guidance-example]');
  if (guidanceExample) {
    input.value = guidanceExample.dataset.guidanceExample;
    saveRecent(guidanceExample.dataset.guidanceExample); renderRecents(); state.query = guidanceExample.dataset.guidanceExample;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    input.focus();
    document.querySelector('.results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const suggestion = t.closest('[data-suggestion]');
  if (suggestion) {
    input.value = suggestion.dataset.suggestion;
    saveRecent(suggestion.dataset.suggestion); renderRecents(); state.query = suggestion.dataset.suggestion;
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    return;
  }
  if (t.closest('[data-reset]')) {
    input.value = '';
    state.query = '';
    state.selectedState = 'All';
    state.selectedStatus = 'All';
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
    input.focus();
    return;
  }
  const copyBtn = t.closest('[data-copy]');
  if (copyBtn) {
    const value = copyBtn.dataset.copy;
    const originalLabel = copyBtn.textContent;
    const done = () => {
      copyBtn.textContent = 'Copied';
      copyBtn.classList.add('is-copied');
      showToast(`Copied ${value}`);
      setTimeout(() => { copyBtn.textContent = originalLabel; copyBtn.classList.remove('is-copied'); }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(() => fallbackCopy(value, done));
    } else {
      fallbackCopy(value, done);
    }
  }
});

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch { showToast(text); }
  document.body.removeChild(ta);
}

$('#drawer-close').addEventListener('click', () => closeDetail());
drawerBackdrop.addEventListener('click', () => closeDetail());
$('#compare-close').addEventListener('click', () => closeCompare());
compareBackdrop.addEventListener('click', () => closeCompare());
compareOpenBtn.addEventListener('click', () => openCompare(compareOpenBtn));
$('#compare-clear-btn').addEventListener('click', () => {
  state.compareCins = [];
  writeUrl();
  renderCompareTray();
  render();
});

showMoreBtn.addEventListener('click', () => {
  state.visibleCount += PAGE_SIZE;
  render();
});

sortSelect.addEventListener('change', () => {
  state.sort = sortSelect.value;
  state.visibleCount = PAGE_SIZE;
  writeUrl();
  render();
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
  if (e.key === '/' && !typing) {
    e.preventDefault();
    input.focus();
    input.select();
  }
  if (e.key === 'Escape' && !compareDrawer.hidden) { closeCompare(); return; }
  if (e.key === 'Escape' && !drawerEl.hidden) { closeDetail(); return; }
  if (e.key === 'Escape' && document.activeElement === input && input.value) {
    input.value = '';
    state.query = '';
    state.visibleCount = PAGE_SIZE;
    writeUrl();
    render();
  }
});

window.addEventListener('popstate', () => {
  readUrl();
  input.value = state.query;
  sortSelect.value = state.sort;
  renderCompareTray();
  if (state.detailCin) {
    const c = companyByCin(state.detailCin);
    if (c) {
      detailBody.innerHTML = detailHTML(c);
      drawerEl.hidden = false;
      drawerBackdrop.hidden = false;
      document.body.style.overflow = 'hidden';
      trapFocus(drawerEl);
    }
  } else if (!drawerEl.hidden) {
    drawerEl.hidden = true; drawerBackdrop.hidden = true; document.body.style.overflow = '';
    releaseFocusTrap();
  }
  render();
});

// ---------- init ----------
readUrl();
input.value = state.query;
sortSelect.value = state.sort;
renderRecents();
renderCompareTray();
render();
if (state.detailCin) {
  const c = companyByCin(state.detailCin);
  if (c) { detailBody.innerHTML = detailHTML(c); drawerEl.hidden = false; drawerBackdrop.hidden = false; document.body.style.overflow = 'hidden'; trapFocus(drawerEl); }
}
