import { test } from 'node:test';
import assert from 'node:assert/strict';
import companies from '../src/companies.json' with { type: 'json' };
import { searchCompanies, suggestCorrections, normalize, levenshtein, scoreCompany, MATCH_THRESHOLD } from '../src/search.js';

test('levenshtein basics', () => {
  assert.equal(levenshtein('bluepeak', 'bluepeak'), 0);
  assert.equal(levenshtein('bluepeaks', 'bluepeak'), 1);
  assert.equal(levenshtein('', 'abc'), 3);
});

test('exact name search finds the company', () => {
  const r = searchCompanies(companies, 'Bluepeak Infra India Limited');
  assert.ok(r.length >= 1);
  assert.equal(r[0].company.company_number, 'U26441RJ1988PLC100137');
});

test('misspelt name still finds Bluepeak (bluepeaks textile)', () => {
  const r = searchCompanies(companies, 'bluepeaks textile');
  assert.ok(r.length >= 1, 'expected at least one result');
  assert.match(r[0].company.name, /Bluepeak/i);
});

test('single distinctive token finds its family', () => {
  const r = searchCompanies(companies, 'Bluepeak');
  assert.ok(r.length >= 10, `expected many Bluepeak companies, got ${r.length}`);
  assert.ok(r.every((x) => /bluepeak/i.test(x.company.name) || /bluepeak/i.test(x.company.old_name || '')));
});

test('old name search lands on current name with old_name match', () => {
  const target = companies.find((c) => c.old_name);
  assert.ok(target, 'dataset should contain old names');
  const r = searchCompanies(companies, target.old_name);
  assert.ok(r.length >= 1);
  assert.equal(r[0].company.company_number, target.company_number);
  assert.equal(r[0].matchedField, 'old_name');
});

test('old name with a typo still finds the company', () => {
  const target = companies.find((c) => c.old_name && c.old_name.includes('Everline'));
  assert.ok(target);
  const r = searchCompanies(companies, 'everline foods');
  assert.ok(r.some((x) => x.company.company_number === target.company_number));
});

test('full company number finds exactly that company first', () => {
  const r = searchCompanies(companies, 'U91543WB1991PTC100411');
  assert.ok(r.length >= 1);
  assert.equal(r[0].company.company_number, 'U91543WB1991PTC100411');
  assert.equal(r[0].matchedField, 'cin');
});

test('partial company number narrows correctly', () => {
  const r = searchCompanies(companies, 'U91543WB1991');
  assert.ok(r.length >= 1);
  assert.equal(r[0].company.company_number, 'U91543WB1991PTC100411');
});

test('legal suffix variations match (Pvt Ltd == Private Limited)', () => {
  const target = companies.find((c) => c.name.includes('Private Limited'));
  assert.ok(target);
  const short = target.name.replace('Private Limited', 'Pvt Ltd');
  const r = searchCompanies(companies, short);
  assert.ok(r.some((x) => x.company.company_number === target.company_number));
});

test('gibberish returns no results', () => {
  const r = searchCompanies(companies, 'zxqwkj vbntpl');
  assert.equal(r.length, 0);
});

test('did-you-mean suggests a correction for a misspelling', () => {
  const s = suggestCorrections(companies, 'bluepeaks textile');
  assert.ok(s.length >= 1, 'expected at least one suggestion');
  assert.ok(s.some((x) => x.to === 'bluepeak'));
});

test('normalize strips punctuation and case', () => {
  assert.equal(normalize('  Blue-Peak,  Pvt. Ltd. '), 'blue peak pvt ltd');
});

test('near-twins are distinguishable in results (Kaveriya Trading)', () => {
  const r = searchCompanies(companies, 'Kaveriya Trading');
  assert.ok(r.length >= 2);
  const cinSet = new Set(r.map((x) => x.company.company_number));
  assert.equal(cinSet.size, r.length, 'each result must be a distinct company');
  // Every result carries the fields needed to tell them apart
  for (const x of r) {
    assert.ok(x.company.company_number);
    assert.ok(x.company.state);
    assert.ok(x.company.status);
  }
});

test('missing-space query still finds the company', () => {
  const r = searchCompanies(companies, 'bluepeaktextiles');
  assert.ok(r.length >= 1, 'expected a result for squashed query');
  assert.ok(r.some((x) => /bluepeak/i.test(x.company.name)));
});

test('LLP query scores a Limited Liability Partnership company above threshold', () => {
  // No LLP companies in the fixture, so verify scoring directly.
  // expandAbbreviations turns 'LLP' into 'limited liability partnership'; after removing
  // 'llp' from LEGAL, 'liability' and 'partnership' are weighted at 1.0 not 0.25.
  const fakeCompany = { company_number: 'TEST', name: 'Bluepeak Limited Liability Partnership', old_name: null };
  const { score } = scoreCompany(fakeCompany, 'LLP');
  assert.ok(score >= MATCH_THRESHOLD, `expected score >= ${MATCH_THRESHOLD}, got ${score}`);
});
