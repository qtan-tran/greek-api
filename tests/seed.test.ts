/* seed.test.ts - the Phase 2 precompute artifact and D1 seed
 * invariants: determinism, ambiguous-key honesty, merge semantics and
 * idempotent SQL shape (src/index-data.ts, decision D17).
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tsv, engine } from './helpers.ts';
import { buildIndex, toSeedSql, sqlQuote, type FormRow } from '../src/index-data.ts';

const ix = buildIndex(tsv);

test('seed: buildIndex is deterministic', () => {
  const again = buildIndex(tsv);
  assert.deepEqual(again, ix);
});

test('seed: counts match the dictionary', () => {
  assert.equal(ix.counts.lemmas, 6210);
  assert.equal(ix.counts.stems, 11333);
  assert.ok(ix.counts.forms > 18000, 'form rows after the key1 merge');
});

test('seed: lemma rows carry rank, lemma, pos, gloss and stems', () => {
  assert.equal(ix.lemmas.length, 6210);
  for (const r of ix.lemmas) {
    assert.equal(typeof r[0], 'number');
    assert.ok(r[1].length > 0 && r[2].length > 0 && r[3].length > 0);
    assert.equal(typeof r[4], 'string', 'stems column joined with | (empty for the stemless allowlist)');
  }
  assert.ok(ix.lemmas.some((r) => r[4].includes('|')), 'stems joined with |');
});

test('seed: no duplicate (key, tier) rows', () => {
  const seen = new Set<string>();
  for (const [key, tier] of ix.forms) {
    const id = key + '\u0000' + tier;
    assert.ok(!seen.has(id), `duplicate form row ${key}/${tier}`);
    seen.add(id);
  }
});

test('seed: ambiguous keys are kept with a null rank, never guessed', () => {
  const amb: FormRow[] = ix.forms.filter((r) => r[2] === null);
  assert.ok(amb.length > 100, 'real dictionaries have ambiguous folded keys');
  /* every ambiguous row must also be a miss in the engine */
  for (const [key, tier] of amb.slice(0, 40)) {
    /* fold the key back to a probe-able token: the folded key is
     * itself a valid lookup input for the same folded indexes */
    assert.equal(engine.lookup(key)?.tier === tier, false,
      `ambiguous row ${key}/${tier} must not resolve in the engine`);
  }
});

test('seed: key1 merge keeps a concrete entry over an ambiguous twin', () => {
  /* for every merged key1 row with an entry, the engine lookup chain
   * must find the same lemma when only accent/breathing differ */
  const key1 = ix.forms.filter((r) => r[1] === 'key1' && r[2] !== null);
  assert.ok(key1.length > 5000);
  for (const [key, , rank] of key1.slice(0, 200)) {
    const res = engine.lookup(key);
    if (res && (res.tier === 'key1')) {
      assert.equal(res.entry.rank, rank, `key1 row ${key} must match the engine entry`);
    }
  }
});

test('seed: toSeedSql is deterministic and idempotent', () => {
  const a = toSeedSql(ix);
  const b = toSeedSql(ix);
  assert.equal(a, b);
  assert.ok(a.startsWith('-- forms-seed.sql'), 'generated header');
  assert.ok(a.includes('DELETE FROM forms;\nDELETE FROM stems;\nDELETE FROM lemmas;'),
    'full reseed: delete before insert');
  assert.ok(a.includes('INSERT OR REPLACE INTO lemmas'), 'lemmas insert');
  assert.ok(a.includes('INSERT OR REPLACE INTO forms'), 'forms insert');
  assert.ok(a.includes('INSERT OR REPLACE INTO stems'), 'stems insert');
});

test('seed: batched inserts stay within D1 limits (<= 100 rows)', () => {
  const lines = toSeedSql(ix).split('\n');
  let current = 0;
  let inValues = false;
  for (const line of lines) {
    if (line.startsWith('INSERT')) { inValues = true; current = 0; continue; }
    if (inValues && line.trimStart().startsWith('(')) { current += 1; continue; }
    if (inValues) {
      assert.ok(current > 0, 'empty insert statement');
      assert.ok(current <= 100, 'insert batch must not exceed 100 rows');
      inValues = false;
    }
  }
});

test('seed: sqlQuote escapes single quotes', () => {
  assert.equal(sqlQuote("l'homme"), "'l''homme'");
  assert.equal(sqlQuote('λόγος'), "'λόγος'");
});
