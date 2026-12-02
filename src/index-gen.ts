/* index-gen.ts - precompute program (run in CI, never per request).
 *
 * Reads data/greek_core_dict.tsv, builds the full lookup index and
 * writes the Phase 2 artifacts into dist/ (gitignored, derived):
 *   forms-index.json  - the index as JSON (tests seed FakeD1 from it)
 *   forms-seed.sql    - the idempotent D1 reseed run by deploy.yml
 * The 10 ms CPU limit of the Workers free tier forbids building
 * indexes inside a request, so the index is built here and shipped
 * (docs/ARCHITECTURE.md, decision D6).
 *
 * Usage: node src/index-gen.ts [data.tsv] [out-dir]
 * Code: MIT License. */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildIndex, toSeedSql } from './index-data.ts';

const dataPath = process.argv[2] || 'data/greek_core_dict.tsv';
const outDir = process.argv[3] || 'dist';

const ix = buildIndex(readFileSync(dataPath, 'utf8'));

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'forms-index.json'), JSON.stringify(ix));
writeFileSync(join(outDir, 'forms-seed.sql'), toSeedSql(ix));

console.log('index-gen: ' + ix.counts.lemmas + ' lemmas, ' + ix.counts.forms +
  ' form keys, ' + ix.counts.stems + ' stems -> ' + outDir +
  '/forms-index.json, ' + outDir + '/forms-seed.sql');
