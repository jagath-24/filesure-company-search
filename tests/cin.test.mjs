import { test } from 'node:test';
import assert from 'node:assert/strict';
import companies from '../src/companies.json' with { type: 'json' };
import { parseCin, ageYears } from '../src/cin.js';

test('parses a full CIN into six labelled segments', () => {
  const p = parseCin('U91543WB1991PTC100411');
  assert.ok(p);
  assert.equal(p.listingLabel, 'Unlisted');
  assert.equal(p.industryCode, '91543');
  assert.equal(p.stateCode, 'WB');
  assert.equal(p.stateName, 'West Bengal');
  assert.equal(p.year, '1991');
  assert.equal(p.ownershipCode, 'PTC');
  assert.equal(p.ownershipLabel, 'Private company');
  assert.equal(p.regNumber, '100411');
  assert.equal(p.segments.length, 6);
});

test('PLC decodes as public limited company', () => {
  const p = parseCin('U26441RJ1988PLC100137');
  assert.equal(p.ownershipLabel, 'Public limited company');
  assert.equal(p.stateName, 'Rajasthan');
});

test('every dataset CIN parses and its year matches the incorporated year', () => {
  for (const c of companies) {
    const p = parseCin(c.company_number);
    assert.ok(p, c.company_number);
    assert.equal(p.year, c.incorporated.slice(0, 4), c.company_number);
    assert.equal(p.segments.map((s) => s.value).join(''), c.company_number);
  }
});

test('rejects malformed CINs', () => {
  assert.equal(parseCin(''), null);
  assert.equal(parseCin('U91543WB1991'), null);
  assert.equal(parseCin(null), null);
});

test('ageYears computes whole years', () => {
  assert.equal(ageYears('2000-01-15', new Date('2026-01-14T00:00:00')), 25);
  assert.equal(ageYears('2000-01-15', new Date('2026-01-15T00:00:00')), 26);
  assert.equal(ageYears('bad'), null);
});
