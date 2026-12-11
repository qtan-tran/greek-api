/* bundle.test.ts - the Phase 3 client bundle gate:
 *  1. every committed bundle module is byte-identical to a fresh
 *     regeneration (stale bundles fail loudly), and the bundled TSV
 *     is exactly the repository dictionary;
 *  2. the bundled JS engine answers identically to the TS engine for
 *     every lemma, every folded form key and every stem in the
 *     dictionary (the same parity gate the D1 Worker is held to);
 *  3. the bundled api.ts (parse/lemma/health/version and the error
 *     model) produces schema-valid, byte-equal responses.
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, root, tsv, validate, loadSchema } from './helpers.ts';
import { buildIndex } from '../src/index-data.ts';
import { bundleModule } from '../src/strip-types.ts';
import { MODULES } from '../src/bundle-gen.ts';
import {
  ENGINE_VERSION, DATA_VERSION, INDEX_FORMAT,
  parse as tsParse, lemma as tsLemma, health as tsHealth, version as tsVersion
} from '../src/api.ts';
import type { DictEntry, LookupResult, MorphHint } from '../src/engine/types.ts';

/* ---- 1. regeneration lock ------------------------------------------- */

test('bundle lock: every committed module regenerates byte-identically', () => {
  for (const [srcPath, outPath] of MODULES) {
    const expected = bundleModule(
      readFileSync(join(root, srcPath), 'utf8'), srcPath, ENGINE_VERSION, DATA_VERSION);
    const actual = readFileSync(join(root, outPath), 'utf8');
    assert.strictEqual(actual, expected,
      outPath + ' is stale; run: node src/bundle-gen.ts');
  }
  assert.strictEqual(
    readFileSync(join(root, 'public/bundle/greek-core-dict.tsv'), 'utf8'), tsv,
    'public/bundle/greek-core-dict.tsv must be a copy of data/greek_core_dict.tsv');
});

test('bundle lock: public/_headers exists and enables CORS for /bundle/', () => {
  const h = readFileSync(join(root, 'public/_headers'), 'utf8');
  assert.match(h, /^\/bundle\/\*$/m);
  assert.match(h, /Access-Control-Allow-Origin: \*/);
  /* The bundle files are mutable under stable names, so a long-lived
   * cache would serve stale modules after a deploy (D22 incident:
   * a consumer saw the pre-D21 morph.js for up to a day). The platform
   * default (revalidate-always + ETag 304) must stay in charge. */
  assert.ok(!/^\s*Cache-Control:/m.test(h),
    'the bundle must revalidate on every load (D22): no Cache-Control override');
});

/* ---- bundle under test ---------------------------------------------- */

const b = await import(pathToFileURL(join(root, 'public/bundle/api.js')).href);
const { Engine } = await import(
  pathToFileURL(join(root, 'public/bundle/engine/engine.js')).href);
const bEngine = new Engine(tsv);

/* ---- 2. engine parity gate ------------------------------------------ */

function stripEntry(e: DictEntry | null | undefined) {
  if (!e) return null;
  return { lemma: e.lemma, stems: e.stems, pos: e.pos, gloss: e.gloss,
    rank: e.rank, derived: e.derived };
}
function sameLookup(a: LookupResult | null, bb: LookupResult | null): boolean {
  if (!a !== !bb) return false;
  if (!a || !bb) return true;
  return a.tier === bb.tier && a.score === bb.score &&
    JSON.stringify(stripEntry(a.entry)) === JSON.stringify(stripEntry(bb.entry));
}
function sameMorph(a: MorphHint | null, bb: MorphHint | null): boolean {
  return JSON.stringify(a) === JSON.stringify(bb);
}

test('bundle parity: the whole dictionary, all folded keys, all stems', () => {
  const ix = buildIndex(tsv);
  const tokens = new Set<string>();
  for (const r of ix.lemmas) tokens.add(r[1]);
  for (const r of ix.forms) tokens.add(r[0]);
  for (const r of ix.stems) tokens.add(r[0]);
  let checked = 0;
  let mismatches = 0;
  for (const token of tokens) {
    const fromBundle = bEngine.lookup(token);
    const fromTs = engine.lookup(token);
    const bm = fromBundle ? bEngine.morph(token, fromBundle.entry) : null;
    const tm = fromTs ? engine.morph(token, fromTs.entry) : null;
    checked += 1;
    if (!sameLookup(fromBundle, fromTs) || !sameMorph(bm, tm)) {
      mismatches += 1;
      if (mismatches <= 5) {
        console.error('bundle parity mismatch on', token,
          'bundle:', JSON.stringify(fromBundle && { tier: fromBundle.tier, score: fromBundle.score, lemma: fromBundle.entry.lemma }),
          'ts:', JSON.stringify(fromTs && { tier: fromTs.tier, score: fromTs.score, lemma: fromTs.entry.lemma }));
      }
    }
  }
  assert.strictEqual(mismatches, 0, mismatches + ' of ' + checked + ' tokens diverge');
  assert.ok(checked > 30000, 'expected the full dictionary sweep, got ' + checked);
});

test('bundle parity: stats() agrees with the TS engine', () => {
  assert.deepEqual(bEngine.stats(), engine.stats());
});

/* ---- 3. api parity and schema validation ----------------------------- */

const parseSchema = loadSchema('schemas/parse-response.schema.json');
const lemmaSchema = loadSchema('schemas/lemma-response.schema.json');

/* forms covering every tier plus the honest-ambiguous and error paths */
const FORMS = [
  'ἐν', 'ἀρχῇ', 'ἦν', 'λόγος', 'θεόν', 'ἐγένετο', 'αὐτοῦ',
  'παιδεύεις', 'ἄγω', 'τῇ', 'ξξξξ', 'ἀγαθοῖς'
];

test('bundle api: parse responses equal the TS api and validate', () => {
  for (const form of FORMS) {
    const bp = b.parse(bEngine, form);
    const tp = tsParse(engine, form);
    /* timing differs; everything else must be identical */
    const strip = (r: any) => {
      const c = structuredClone(r);
      delete c.meta.generatedIn;
      return c;
    };
    assert.deepEqual(strip(bp), strip(tp), 'parse diverged for ' + form);
    const errs = validate(parseSchema, bp);
    assert.strictEqual(errs.length, 0, form + ': ' + errs.join('; '));
  }
});

test('bundle api: parse error model is shared', () => {
  for (const bad of ['', 'latin', 'x'.repeat(300)]) {
    assert.throws(() => b.parse(bEngine, bad), (err: any) =>
      err instanceof b.ApiError && err instanceof Error && err.status === 400);
  }
});

test('bundle api: lemma responses equal the TS api and validate', () => {
  for (const head of ['ἄγω', 'λόγος', 'ὁ']) {
    const bl = b.lemma(bEngine, head);
    const tl = tsLemma(engine, head);
    assert.deepEqual(bl, tl, 'lemma diverged for ' + head);
    const errs = validate(lemmaSchema, bl);
    assert.strictEqual(errs.length, 0, head + ': ' + errs.join('; '));
  }
  assert.throws(() => b.lemma(bEngine, 'missingheadword'), (err: any) =>
    err instanceof b.ApiError && err.status === 404);
});

test('bundle api: version() and health() agree with the TS api', () => {
  assert.deepEqual(b.version(), tsVersion());
  assert.deepEqual(b.health(bEngine), tsHealth(engine));
  assert.strictEqual(b.ENGINE_VERSION, ENGINE_VERSION);
  assert.strictEqual(b.DATA_VERSION, DATA_VERSION);
  assert.strictEqual(b.INDEX_FORMAT, INDEX_FORMAT);
});
