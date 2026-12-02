/* core.ts - the D1-backed data prefetch for the Worker.
 *
 * A parse request never builds an index and never loops over D1: it
 * prefetches (1) the form rows for the four folded keys of the token
 * and (2) every stem the ending tier could probe, each in one batched
 * query, then answers through the same pure functions the in-memory
 * engine uses (lookupWith, resolveEnding, morphHint). Response parity
 * is therefore by construction and locked by tests/worker.test.ts.
 * Code: MIT License. */

import { keyA, key0, key1, bk, normalizeForm } from '../engine/fold.ts';
import { lookupWith } from '../engine/engine.ts';
import { resolveEnding, probeStems } from '../engine/ending.ts';
import { morphHint } from '../engine/morph.ts';
import type { DictEntry, LookupResult, MorphHint } from '../engine/types.ts';
import { validateForm, parse as apiParse, type ParseCore, type ParseResponse } from '../api.ts';
import {
  FORMS_SQL, STEMS_SQL, LEMMA_SQL, COUNTS_SQL, rowToEntry,
  type D1Database, type FormKeyRow, type StemJoinRow, type LemmaDbRow, type CountRow
} from '../d1.ts';

/* All folded keys of a token, deduplicated for one forms query. */
function foldedKeys(t: string): string[] {
  return [...new Set([keyA(t), key0(t), key1(t), bk(t)])];
}

/* key -> tier -> entry (null = ambiguous key). */
export type FormData = Map<string, Map<string, DictEntry | null>>;
/* stem -> kind -> entry. */
export type StemData = Map<string, Map<string, DictEntry>>;

export async function fetchFormData(db: D1Database, t: string): Promise<FormData> {
  const keys = foldedKeys(t);
  const rows = (await db.prepare(FORMS_SQL(keys.length)).bind(...keys)
    .all<FormKeyRow>()).results;
  const out: FormData = new Map();
  for (const r of rows) {
    let byTier = out.get(r.key);
    if (!byTier) { byTier = new Map(); out.set(r.key, byTier); }
    if (r.lemma_id === null || r.lemma === null) {
      byTier.set(r.tier, null);
    } else {
      byTier.set(r.tier, rowToEntry({
        id: r.lemma_id, lemma: r.lemma, pos: r.pos ?? '',
        gloss: r.gloss ?? '', stems: r.stems ?? ''
      }));
    }
  }
  return out;
}

export async function fetchStemData(db: D1Database, t: string): Promise<StemData> {
  const probes = probeStems(t);
  const out: StemData = new Map();
  if (!probes.length) return out;
  const rows = (await db.prepare(STEMS_SQL(probes.length)).bind(...probes)
    .all<StemJoinRow>()).results;
  for (const r of rows) {
    let byKind = out.get(r.stem);
    if (!byKind) { byKind = new Map(); out.set(r.stem, byKind); }
    byKind.set(r.kind, rowToEntry(r));
  }
  return out;
}

export async function fetchLemmaEntry(db: D1Database, headword: string): Promise<DictEntry | null> {
  const r = await db.prepare(LEMMA_SQL).bind(headword).first<LemmaDbRow>();
  return r ? rowToEntry(r) : null;
}

export async function fetchCounts(db: D1Database): Promise<CountRow> {
  return (await db.prepare(COUNTS_SQL).first<CountRow>()) ??
    { lemmas: 0, forms: 0, stems: 0 };
}

/* The same normalization api.parse() applies before lookup: trim,
 * validate (throws ApiError 400), NFC + lowercase + grave-to-acute. */
export function normalizeForLookup(form: string): string {
  return normalizeForm(validateForm(form));
}

/* Synchronous Core over the prefetched rows; api.parse() reads only
 * this, so the Worker produces the same response object as the
 * in-memory engine. */
export class TokenCore implements ParseCore {
  private forms: FormData;
  private stems: StemData;
  constructor(forms: FormData, stems: StemData) {
    this.forms = forms;
    this.stems = stems;
  }

  lookup(token: string): LookupResult | null {
    return lookupWith(token, (tier, key) => {
      const byTier = this.forms.get(key);
      if (!byTier) return undefined;
      /* the bare-letters step reads the same merged key1 rows */
      return byTier.get(tier === 'bk' ? 'key1' : tier);
    }, (t) => resolveEnding(t, (cand) => {
      for (const p of cand.probes) {
        const byKind = this.stems.get(p.stem);
        const e = byKind && byKind.get(p.kind);
        if (e) return { e, stemLen: p.stem.length };
      }
      return null;
    }));
  }

  morph(token: string, entry: DictEntry | null): MorphHint | null {
    return morphHint(token, entry);
  }
}

/* Prefetch everything one parse needs, in two batched D1 queries. */
export async function prefetchCore(db: D1Database, form: string): Promise<TokenCore> {
  const normalized = normalizeForLookup(form);
  const [forms, stems] = await Promise.all([
    fetchFormData(db, normalized),
    fetchStemData(db, normalized)
  ]);
  return new TokenCore(forms, stems);
}

/* The /v1/parse route body: prefetch, then build the response through
 * the shared api.parse(). The parity tests call this directly. */
export async function parseWithD1(
  db: D1Database, form: string, opts?: { max?: number }
): Promise<ParseResponse> {
  const core = await prefetchCore(db, form);
  return apiParse(core, form, opts);
}
