/* index-gen.ts - precompute program (run in CI, never per request).
 *
 * Reads data/greek_core_dict.tsv, builds the full lookup index and
 * writes dist/forms-index.json: the deterministic artifact that Phase
 * 2 seeds into D1. The 10 ms CPU limit of the Workers free tier
 * forbids building indexes inside a request, so the index is built
 * here and shipped (docs/ARCHITECTURE.md, decision D2).
 *
 * Usage: node src/index-gen.ts [data.tsv] [out.json]
 * Code: MIT License. */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Engine } from './engine/engine.ts';
import { keyA, key0, key1, bk } from './engine/fold.ts';
import { ENGINE_VERSION, DATA_VERSION, INDEX_FORMAT } from './api.ts';

const dataPath = process.argv[2] || 'data/greek_core_dict.tsv';
const outPath = process.argv[3] || 'dist/forms-index.json';

const tsv = readFileSync(dataPath, 'utf8');
const engine = new Engine(tsv);
const raw = engine.rawIndexes();

/* Lemma rows: [id, lemma, pos, gloss, rank]. */
const lemmas = raw.entries.map((e) => [e.rank, e.lemma, e.pos, e.gloss]);

/* Form-key rows: [key, tier, lemmaId]. Ambiguous keys are skipped:
   the worker must return ambiguous=true for them, not a guess. */
const forms: [string, string, number][] = [];
function collect(idx: Record<string, unknown>, tier: string): void {
  for (const k of Object.keys(idx)) {
    const v = idx[k];
    if (v && typeof v === 'object' && 'lemma' in (v as object)) {
      forms.push([k, tier, (v as { rank: number }).rank]);
    }
  }
}
collect(raw.idxA, 'exact');
collect(raw.idx0, 'key0');
collect(raw.idx1, 'key1');
collect(raw.idx2, 'key1');

/* Stem rows for tier 3: [stem, lemmaId, kind] where kind is
   n (noun), v (verb) or m (middle-preferred verb). */
const stems: [string, number, string][] = [];
function collectStems(idx: Record<string, { rank: number }>, kind: string): void {
  for (const k of Object.keys(idx)) stems.push([k, idx[k].rank, kind]);
}
collectStems(raw.stemN, 'n');
collectStems(raw.stemV, 'v');
collectStems(raw.stemVM, 'm');

forms.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2]));
stems.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));

const out = {
  engine: ENGINE_VERSION,
  data: DATA_VERSION,
  indexFormat: INDEX_FORMAT,
  counts: {
    lemmas: lemmas.length,
    forms: forms.length,
    stems: stems.length
  },
  lemmas,
  forms,
  stems
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(out));
console.log('index-gen: ' + lemmas.length + ' lemmas, ' + forms.length +
  ' form keys, ' + stems.length + ' stems -> ' + outPath);
