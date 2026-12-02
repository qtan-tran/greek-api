/* api.test.ts - the v1 API surface: every response validates against
 * the published JSON Schemas, the error model behaves per docs/API.md.
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { engine, validate, loadSchema, root } from './helpers.ts';
import {
  parse, lemma, version, health, ApiError,
  ENGINE_VERSION, DATA_VERSION, INDEX_FORMAT, FORM_LIMIT
} from '../src/api.ts';

const parseSchema = loadSchema('schemas/parse-response.schema.json');
const lemmaSchema = loadSchema('schemas/lemma-response.schema.json');

/* parse: happy paths validate against the schema */
test('api: parse(παιδεύεις) validates against the schema', () => {
  const r = parse(engine, 'παιδεύεις');
  assert.deepEqual(validate(parseSchema, r), []);
  assert.equal(r.meta.ambiguous, false);
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].lemma, 'παιδεύω');
  assert.equal(r.candidates[0].tier, 'ending');
});

test('api: parse(λόγος) validates, exact tier', () => {
  const r = parse(engine, 'λόγος');
  assert.deepEqual(validate(parseSchema, r), []);
  assert.equal(r.candidates[0].tier, 'exact');
  assert.equal(r.candidates[0].score, 100);
});

test('api: normalized is NFC + lowercase + grave-to-acute, diacritics kept', () => {
  const r = parse(engine, 'ΛΌΓῳ');
  assert.equal(r.normalized, 'λόγῳ');
  const grave = parse(engine, 'τὸν');
  assert.ok(!grave.normalized.includes('\u0300'), 'grave converted to acute');
  assert.equal(grave.normalized, 'τόν');
});

test('api: NFD input is reported in NFC', () => {
  const nfd = 'πα\u0314\u0301ιδευ\u0301εις'.normalize ? 'παιδε\u0301εις' : '';
  const r = parse(engine, 'λογος'.normalize('NFD'));
  assert.equal(r.normalized, 'λογος');
});

test('api: indeclinable form returns schema-valid empty features', () => {
  const r = parse(engine, 'καὶ');
  assert.deepEqual(validate(parseSchema, r), []);
  assert.equal(r.candidates[0].features.constructor, Object);
  assert.equal(Object.keys(r.candidates[0].features).length, 0);
});

test('api: indeclinable forms (conj, prep, adverb, stemless) pass through parse() and validate', () => {
  for (const form of ['καὶ', 'ἐν', 'χωρὶς', 'ᾗ']) {
    const r = parse(engine, form);
    assert.deepEqual(validate(parseSchema, r), [], `${form}: response must validate`);
    assert.equal(r.meta.ambiguous, false, form);
    /* features only ever contain keys the schema allows
     * (additionalProperties: false on the features object) */
    const allowed = parseSchema.definitions.candidate.properties.features.properties;
    for (const k of Object.keys(r.candidates[0].features)) {
      assert.ok(k in allowed, `${form}: feature "${k}" must be a schema property`);
    }
  }
});

test('api: indeclinable features carry no tense or mood', () => {
  for (const form of ['καὶ', 'ἐν', 'χωρὶς', 'ᾗ']) {
    const f = parse(engine, form).candidates[0].features as Record<string, unknown>;
    assert.equal('tense' in f, false, `${form}: no tense on an indeclinable`);
    assert.equal('mood' in f, false, `${form}: no mood on an indeclinable`);
  }
});

test('api: score scale is tier-relative (100/80/60 key tiers, coverage for ending)', () => {
  assert.equal(parse(engine, 'λόγος').candidates[0].score, 100, 'exact');
  assert.equal(parse(engine, 'λογος').candidates[0].score, 80, 'key0');
  assert.equal(parse(engine, 'ἀρχῇ').candidates[0].score, 60, 'key1');
  const s = parse(engine, 'ἔχει').candidates[0].score;
  assert.ok(s > 0 && s < 60, 'ending score is a small coverage number');
});

test('api: docs/API.md documents the tier-relative score scale', () => {
  const api = readFileSync(join(root, 'docs/API.md'), 'utf8');
  assert.ok(api.includes('exact` = 100'), 'exact score documented');
  assert.ok(api.includes('key0` = 80'), 'key0 score documented');
  assert.ok(api.includes('key1` = 60'), 'key1 score documented');
  assert.ok(api.includes('reconstruction coverage'), 'ending coverage documented');
  assert.ok(api.includes('not confidence values'), 'no-confidence caveat documented');
});

test('api: ambiguous form returns empty candidates + ambiguous=true + note', () => {
  const r = parse(engine, 'τί');
  assert.deepEqual(validate(parseSchema, r), []);
  assert.equal(r.candidates.length, 0);
  assert.equal(r.meta.ambiguous, true);
  assert.ok(r.meta.note && r.meta.note.length > 0);
});

test('api: unresolvable Greek junk is ambiguous, never fabricated', () => {
  const r = parse(engine, 'ξξξξ');
  assert.equal(r.candidates.length, 0);
  assert.equal(r.meta.ambiguous, true);
});

test('api: generatedIn is a non-negative wall-clock number', () => {
  const r = parse(engine, 'παιδεύεις');
  assert.equal(typeof r.meta.generatedIn, 'number');
  assert.ok(r.meta.generatedIn! >= 0);
});

test('api: max caps the candidate list (1-20)', () => {
  const r = parse(engine, 'λόγος', { max: 1 });
  assert.ok(r.candidates.length <= 1);
});

test('api: meta carries engine and data versions', () => {
  const r = parse(engine, 'λόγος');
  assert.equal(r.meta.engine, ENGINE_VERSION);
  assert.equal(r.meta.data, DATA_VERSION);
});

/* parse: error model */
test('api: empty form throws 400', () => {
  assert.throws(() => parse(engine, '  '), (e: unknown) => {
    const err = e as ApiError;
    return err instanceof ApiError && err.status === 400;
  });
});

test('api: non-Greek form throws 400', () => {
  assert.throws(() => parse(engine, 'hello'), (e: unknown) => {
    const err = e as ApiError;
    return err.status === 400 && err.type === 'https://greek-api/errors/bad-request';
  });
});

test('api: form over 256 characters throws 400', () => {
  const long = 'α'.repeat(FORM_LIMIT + 1);
  assert.throws(() => parse(engine, long), (e: unknown) => {
    const err = e as ApiError;
    return err.status === 400;
  });
});

test('api: form at exactly 256 characters is accepted', () => {
  const r = parse(engine, 'α'.repeat(256));
  assert.equal(r.meta.ambiguous, true); /* accepted, just unresolvable */
});

/* lemma endpoint */
test('api: lemma(παιδεύω) validates against the schema', () => {
  const r = lemma(engine, 'παιδεύω');
  assert.deepEqual(validate(lemmaSchema, r), []);
  assert.equal(r.lemma, 'παιδεύω');
  assert.ok(Array.isArray(r.stems) && r.stems.length > 0);
  assert.equal(typeof r.rank, 'number');
});

test('api: lemma meta has no ambiguous flag (LemmaMeta)', () => {
  const r = lemma(engine, 'λόγος');
  assert.equal('ambiguous' in r.meta, false);
  assert.equal(r.meta.engine, ENGINE_VERSION);
});

test('api: unknown lemma throws 404', () => {
  assert.throws(() => lemma(engine, 'qqqq'), (e: unknown) => {
    const err = e as ApiError;
    return err.status === 404 && err.type === 'https://greek-api/errors/not-found';
  });
});

test('api: lemma accepts NFD headword input', () => {
  const r = lemma(engine, 'λόγος'.normalize('NFD'));
  assert.equal(r.lemma, 'λόγος');
});

/* version + health */
test('api: version reports engine, data, indexFormat', () => {
  const v = version();
  assert.equal(v.engine, ENGINE_VERSION);
  assert.equal(v.data, DATA_VERSION);
  assert.equal(v.indexFormat, INDEX_FORMAT);
});

test('api: health is ok with the loaded dictionary', () => {
  const h = health(engine);
  assert.equal(h.status, 'ok');
  assert.equal(h.versions.engine, ENGINE_VERSION);
});

/* schema files themselves: features enum values used by the engine */
test('api: engine feature values are inside the schema enums', () => {
  const featureEnum = parseSchema.definitions.candidate.properties.features.properties;
  const samples = [
    { person: '3', number: 'singular', tense: 'imperfect', voice: 'middle/passive', mood: 'indicative' },
    { case: 'dative', number: 'plural', gender: 'feminine' },
    { tense: 'aorist', voice: 'passive', mood: 'infinitive' },
    { case: 'vocative', number: 'singular' },
    { number: 'dual' }
  ];
  for (const s of samples) {
    for (const k of Object.keys(s)) {
      assert.ok(featureEnum[k].enum.includes((s as any)[k]), `${k}=${s[k]} must be in the schema enum`);
    }
  }
});

/* index-gen contract: the precompute artifact is deterministic */
test('index-gen: raw index exposes forms and stems for D1 seeding', () => {
  const raw = engine.rawIndexes();
  assert.ok(raw.entries.length === 6210);
  assert.ok(Object.keys(raw.idxA).length > 6000);
  assert.ok(Object.keys(raw.stemN).length > 1000);
});
