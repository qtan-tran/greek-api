import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// P0 repo-integrity suite: locks the dictionary data invariants, the
// documentation sweep, and the schema/API surface until the engine port
// (Phase 1) adds the morphology test gates.

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TSV = join(root, 'data', 'greek_core_dict.tsv');

const EXPECTED_ENTRIES = 6210;
const STEMLESS_ALLOWLIST = ['ᾗ']; // U+1F97, indeclinable adverb: exactly one known entry

function readUtf8(relPath: string): string {
  return readFileSync(join(root, relPath), 'utf8');
}

test('data: greek_core_dict.tsv invariants', () => {
  const tsv = readFileSync(TSV, 'utf8');
  assert.ok(tsv.endsWith('\n'), 'file must end with a newline');
  const rows = tsv.slice(0, -1).split('\n');
  assert.equal(rows.length, EXPECTED_ENTRIES, `expected ${EXPECTED_ENTRIES} entries`);

  const lemmas = [];
  let stemless = 0;
  for (const [index, line] of rows.entries()) {
    const lineNo = index + 1;
    const cols = line.split('\t');
    assert.equal(cols.length, 4, `line ${lineNo}: expected 4 columns`);
    const [lemma, stems, pos, gloss] = cols;
    assert.ok(lemma.length > 0, `line ${lineNo}: empty lemma`);
    assert.ok(pos.length > 0, `line ${lineNo}: empty POS`);
    assert.ok(gloss.length > 0, `line ${lineNo}: empty gloss`);
    assert.equal(lemma, lemma.normalize('NFC'), `line ${lineNo}: lemma is not NFC`);
    if (stems.length === 0) {
      stemless += 1;
      assert.ok(STEMLESS_ALLOWLIST.includes(lemma), `line ${lineNo}: unexpected stemless lemma`);
    }
    lemmas.push(lemma);
  }
  assert.equal(new Set(lemmas).size, lemmas.length, 'lemmas must be unique');
  assert.equal(stemless, STEMLESS_ALLOWLIST.length, 'stemless entry count must match the allowlist');
});

test('data: no mojibake or forbidden characters', () => {
  const tsv = readFileSync(TSV, 'utf8');
  assert.ok(!tsv.includes('\uFFFD'), 'dictionary must contain no U+FFFD');
  assert.ok(!tsv.includes('\u2014'), 'dictionary must contain no em dash (ecosystem convention)');
});

test('docs: sweep (no em dash, no U+FFFD, no CJK)', () => {
  const docFiles = [
    'README.md',
    'docs/ACCURACY.md',
    'docs/API.md',
    'docs/ARCHITECTURE.md',
    'docs/COPYRIGHT.md',
    'docs/DECISIONS.md',
    'docs/DEPLOY.md',
    'docs/ROADMAP.md',
  ];
  for (const rel of docFiles) {
    const text = readUtf8(rel);
    assert.ok(!text.includes('\u2014'), `${rel}: no em dash`);
    assert.ok(!text.includes('\uFFFD'), `${rel}: no U+FFFD`);
    const cjk = text.match(/[\u3400-\u9fff\uf900-\ufaff]/);
    assert.equal(cjk, null, `${rel}: no CJK`);
  }
});

test('schemas and openapi are valid JSON with the required v1 surface', () => {
  const openapi = JSON.parse(readUtf8('openapi.json'));
  assert.equal(openapi.openapi, '3.1.0');
  const paths = Object.keys(openapi.paths);
  for (const p of ['/v1/parse', '/v1/lemma/{headword}', '/v1/version', '/v1/health']) {
    assert.ok(paths.includes(p), `openapi must declare ${p}`);
  }
  const schemaFiles = readdirSync(join(root, 'schemas'));
  assert.ok(schemaFiles.length >= 3, 'expected at least 3 schema files');
  for (const f of schemaFiles) {
    const parsed = JSON.parse(readUtf8(join('schemas', f)));
    assert.ok(parsed.$schema && parsed.title, `schemas/${f}: expected $schema and title`);
  }
});

test('openapi: consistency invariants locked by expert review', () => {
  const openapi = JSON.parse(readUtf8('openapi.json'));
  const schemas = openapi.components.schemas;

  // form parameter limit is 256 characters (one word, not a paragraph)
  const formParam = openapi.paths['/v1/parse'].get.parameters.find((p) => p.name === 'form');
  assert.equal(formParam.schema.maxLength, 256, 'form maxLength must be 256');

  // ParseResponse.meta requires ambiguous; LemmaResponse.meta does not
  assert.ok(schemas.Meta.required.includes('ambiguous'), 'ParseResponse Meta must require ambiguous');
  const lemmaMeta = schemas.LemmaMeta;
  assert.ok(lemmaMeta, 'LemmaMeta must exist');
  assert.ok(!lemmaMeta.required.includes('ambiguous'), 'LemmaMeta must not require ambiguous');
  assert.equal(
    schemas.LemmaResponse.properties.meta.$ref,
    '#/components/schemas/LemmaMeta',
    'LemmaResponse must reference LemmaMeta'
  );

  // tier enum is the contract for the P1 TypeScript port
  const tierEnum = schemas.Candidate.properties.tier.enum;
  assert.deepEqual(tierEnum, ['exact', 'key0', 'key1', 'ending']);

  // normalized semantics are documented (NFC + lowercase + grave-to-acute)
  const normDesc = schemas.ParseResponse.properties.normalized.description;
  assert.ok(normDesc && normDesc.includes('NFC'), 'normalized description must document NFC');

  // generatedIn is wall-clock, not CPU time
  const genDesc = schemas.Meta.properties.generatedIn.description;
  assert.ok(genDesc && genDesc.includes('wall-clock'), 'generatedIn must be documented as wall-clock');
});

test('repo: required files exist and are non-empty', () => {
  const required = [
    'LICENSE',
    '.gitignore',
    'wrangler.jsonc',
    '.github/workflows/test.yml',
    '.github/workflows/deploy.yml',
    'migrations/0001_init.sql',
    'migrations/0002_meta.sql',
    'public/index.html',
    'public/_headers',
    'public/bundle/api.js',
    'public/bundle/engine/engine.js',
    'public/bundle/greek-core-dict.tsv',
    'docs/DECISIONS.md',
    'docs/ROADMAP.md',
    'docs/ARCHITECTURE.md',
    'docs/API.md',
    'docs/ACCURACY.md',
    'docs/COPYRIGHT.md',
  ];
  for (const rel of required) {
    const text = readUtf8(rel);
    assert.ok(text.trim().length > 0, `${rel} must not be empty`);
  }
});

test('public: the served openapi.json is a byte-identical copy', () => {
  assert.equal(readUtf8('public/openapi.json'), readUtf8('openapi.json'),
    'public/openapi.json must stay in sync with the root specification');
  const page = readUtf8('public/index.html');
  assert.ok(page.includes('/v1/parse'), 'the docs page must show the parse endpoint');
});

test('deploy: the workflow is gated and seeds D1 from git', () => {
  const wf = readUtf8('.github/workflows/deploy.yml');
  assert.ok(wf.includes("vars.DEPLOY_ENABLED == 'true'"),
    'deploys are opt-in until the owner finishes the Cloudflare setup');
  assert.ok(wf.includes('node --test "tests/*.test.ts"'), 'tests gate every deploy');
  assert.ok(wf.includes('node src/index-gen.ts'), 'the index is rebuilt in CI');
  assert.ok(wf.includes('migrations/0001_init.sql'), 'schema applied before the seed');
  assert.ok(wf.includes('dist/forms-seed.sql'), 'D1 is reseeded from the generated artifact');
  assert.ok(wf.includes('wrangler@4 deploy'), 'the worker deploys with wrangler');
});

test('deploy: the reseed is conditional on the seed hash (D20)', () => {
  const wf = readUtf8('.github/workflows/deploy.yml');
  assert.ok(wf.includes('migrations/0002_meta.sql'),
    'the meta table migration must be applied');
  assert.ok(wf.includes("SELECT value FROM meta WHERE key = 'seed_hash'"),
    'the applied-seed hash is read from the database, not from CI state');
  assert.ok(wf.includes('SEED_HASH') && wf.includes('skipping the reseed'),
    'an unchanged seed must skip the reseed entirely');
  assert.ok(wf.includes("INSERT OR REPLACE INTO meta (key, value) VALUES ('seed_hash'"),
    'a successful reseed records its hash (self-healing on interruption)');
  const meta = readUtf8('migrations/0002_meta.sql');
  assert.ok(meta.includes('CREATE TABLE IF NOT EXISTS meta'),
    'the meta migration is idempotent');
});
