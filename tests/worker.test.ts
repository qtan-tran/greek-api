/* worker.test.ts - the Phase 2 Worker over an in-memory FakeD1:
 * routing, headers, error model, and the parity gate: the D1-backed
 * core must answer identically to the in-memory Engine for every
 * lemma, every folded form key and every stem in the dictionary.
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, validate, loadSchema, tsv } from './helpers.ts';
import { buildIndex } from '../src/index-data.ts';
import { FakeD1 } from './fake-d1.ts';
import { handleRequest, type Env } from '../src/worker/index.ts';
import { parseWithD1, fetchFormData, fetchStemData, TokenCore } from '../src/worker/core.ts';
import { parse as apiParse } from '../src/api.ts';
import type { DictEntry, LookupResult, MorphHint } from '../src/engine/types.ts';

const ix = buildIndex(tsv);
const parseSchema = loadSchema('schemas/parse-response.schema.json');
const lemmaSchema = loadSchema('schemas/lemma-response.schema.json');
const errorSchema = loadSchema('schemas/error.schema.json');

const seededDb = FakeD1.fromIndex(ix);

function mkEnv(db?: FakeD1): Env {
  return { DB: db ?? seededDb };
}

async function get(env: Env, path: string): Promise<{ status: number; headers: Headers; body: any }> {
  const res = await handleRequest(new Request('https://api.test' + path), env);
  return { status: res.status, headers: res.headers, body: await res.json() };
}

/* ---- parity gate ---------------------------------------------------- */

/* Compare a D1-backed answer with the engine answer: entry, tier,
 * score and the morphology hint must all be identical. */
function stripEntry(e: DictEntry | null | undefined) {
  if (!e) return null;
  return { lemma: e.lemma, stems: e.stems, pos: e.pos, gloss: e.gloss,
    rank: e.rank, derived: e.derived };
}
function sameLookup(a: LookupResult | null, b: LookupResult | null): boolean {
  if (!a !== !b) return false;
  if (!a || !b) return true;
  return a.tier === b.tier && a.score === b.score &&
    JSON.stringify(stripEntry(a.entry)) === JSON.stringify(stripEntry(b.entry));
}
function sameMorph(a: MorphHint | null, b: MorphHint | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

test('worker parity: the whole dictionary, all folded keys, all stems', async () => {
  const db = seededDb;
  let checked = 0;
  let mismatches = 0;
  const tokens = new Set<string>();
  for (const r of ix.lemmas) tokens.add(r[1]);
  for (const r of ix.forms) tokens.add(r[0]);
  for (const r of ix.stems) tokens.add(r[0]);
  for (const token of tokens) {
    /* core-level parity: fold the raw token exactly as lookup does */
    const [forms, stems] = await Promise.all([
      fetchFormData(seededDb, token),
      fetchStemData(seededDb, token)
    ]);
    const core = new TokenCore(forms, stems);
    const a = core.lookup(token);
    const am = a ? core.morph(token, a.entry) : null;
    const b = engine.lookup(token);
    const bm = b ? engine.morph(token, b.entry) : null;
    checked += 1;
    if (!sameLookup(a, b) || !sameMorph(am, bm)) {
      mismatches += 1;
      if (mismatches <= 5) {
        console.error('parity mismatch on', token,
          'worker:', JSON.stringify(a && { tier: a.tier, score: a.score, lemma: a.entry.lemma }),
          'engine:', JSON.stringify(b && { tier: b.tier, score: b.score, lemma: b.entry.lemma }));
      }
    }
  }
  assert.equal(mismatches, 0, `${mismatches}/${checked} tokens diverge between D1 and engine`);
  assert.ok(checked > 30000, 'the sweep must cover the whole dictionary');
});

test('worker parity: parse responses are byte-identical (modulo timing)', async () => {
  const db = seededDb;
  for (const form of ['παιδεύεις', 'λόγος', 'ἀρχῇ', 'καὶ', 'ᾗ', 'τί', 'ξξξξ',
    'ἐγένετο', 'αὐτοῦ', 'λέγοντας', 'ἐθέλομεν']) {
    const viaD1 = await parseWithD1(seededDb, form);
    const viaEngine = apiParse(engine, form);
    assert.deepEqual(viaD1.candidates, viaEngine.candidates, form);
    assert.equal(viaD1.meta.ambiguous, viaEngine.meta.ambiguous, form);
    assert.equal(viaD1.normalized, viaEngine.normalized, form);
    assert.deepEqual(validate(parseSchema, viaD1), [], `${form}: schema valid`);
  }
});

/* ---- HTTP surface ---------------------------------------------------- */

test('worker: GET /v1/version matches the api builder', async () => {
  const r = await get(mkEnv(), '/v1/version');
  assert.equal(r.status, 200);
  assert.equal(r.body.engine, '0.1.0');
  assert.equal(r.body.indexFormat, 'index-2');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=86400');
});

test('worker: GET /v1/health reports ok with the seeded database', async () => {
  const r = await get(mkEnv(), '/v1/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('worker: health is degraded with an empty database', async () => {
  const r = await get(mkEnv(new FakeD1()), '/v1/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'degraded');
});

test('worker: parse over HTTP validates against the schema', async () => {
  const r = await get(mkEnv(), '/v1/parse?form=' + encodeURIComponent('παιδεύεις'));
  assert.equal(r.status, 200);
  assert.deepEqual(validate(parseSchema, r.body), []);
  assert.equal(r.body.candidates[0].lemma, 'παιδεύω');
  assert.equal(r.body.candidates[0].tier, 'ending');
});

test('worker: parse at the exact tier scores 100', async () => {
  const r = await get(mkEnv(), '/v1/parse?form=' + encodeURIComponent('λόγος'));
  assert.equal(r.body.candidates[0].tier, 'exact');
  assert.equal(r.body.candidates[0].score, 100);
});

test('worker: ambiguous form returns empty candidates over HTTP', async () => {
  const r = await get(mkEnv(), '/v1/parse?form=' + encodeURIComponent('τί'));
  assert.equal(r.status, 200);
  assert.equal(r.body.candidates.length, 0);
  assert.equal(r.body.meta.ambiguous, true);
  assert.deepEqual(validate(parseSchema, r.body), []);
});

test('worker: empty database still answers honestly (ambiguous, no 500)', async () => {
  const r = await get(mkEnv(new FakeD1()), '/v1/parse?form=' + encodeURIComponent('λόγος'));
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.ambiguous, true);
});

test('worker: missing form is a 400 problem', async () => {
  const r = await get(mkEnv(), '/v1/parse');
  assert.equal(r.status, 400);
  assert.equal(r.body.type, 'https://greek-api/errors/bad-request');
  assert.deepEqual(validate(errorSchema, r.body), []);
});

test('worker: non-Greek form is a 400 problem', async () => {
  const r = await get(mkEnv(), '/v1/parse?form=hello');
  assert.equal(r.status, 400);
  assert.equal(r.body.status, 400);
  assert.ok(r.body.detail);
});

test('worker: unknown path under /v1 is a 404 problem', async () => {
  const r = await get(mkEnv(), '/v1/nope');
  assert.equal(r.status, 404);
  assert.equal(r.body.type, 'https://greek-api/errors/not-found');
  assert.deepEqual(validate(errorSchema, r.body), []);
});

test('worker: POST to a v1 route is rejected', async () => {
  const res = await handleRequest(
    new Request('https://api.test/v1/parse?form=x', { method: 'POST' }), mkEnv());
  assert.equal(res.status, 404);
});

test('worker: CORS headers on every v1 response', async () => {
  const r = await get(mkEnv(), '/v1/version');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const res = await handleRequest(
    new Request('https://api.test/v1/parse', { method: 'OPTIONS' }), mkEnv());
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('worker: /v1/lemma/{headword} validates and matches the engine', async () => {
  const r = await get(mkEnv(), '/v1/lemma/' + encodeURIComponent('παιδεύω'));
  assert.equal(r.status, 200);
  assert.deepEqual(validate(lemmaSchema, r.body), []);
  assert.equal(r.body.lemma, 'παιδεύω');
  assert.equal(r.body.rank, engine.lemma('παιδεύω')?.rank);
});

test('worker: lemma lookup accepts NFD and surrounding spaces', async () => {
  const r = await get(mkEnv(), '/v1/lemma/' + encodeURIComponent(' λόγος '.normalize('NFD')));
  assert.equal(r.status, 200);
  assert.equal(r.body.lemma, 'λόγος');
});

test('worker: unknown lemma is a 404 problem', async () => {
  const r = await get(mkEnv(), '/v1/lemma/' + encodeURIComponent('qqqq'));
  assert.equal(r.status, 404);
  assert.equal(r.body.type, 'https://greek-api/errors/not-found');
  assert.deepEqual(validate(errorSchema, r.body), []);
});
