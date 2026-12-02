/* api.ts - the public greek-api surface (v1).
 *
 * Pure functions over an Engine instance: the same code backs the
 * Node tests, the Cloudflare Worker (P2) and the client bundle.
 * Every response validates against schemas/*.schema.json; the tests
 * enforce this with a local validator (zero runtime dependencies).
 * Code: MIT License. */

import { normalizeForm } from './engine/fold.ts';
import type { DictEntry, Features, LookupResult, MorphHint } from './engine/types.ts';

export const ENGINE_VERSION = '0.1.0';
export const DATA_VERSION = 'dict-1.0.0';
/* index-2: form rows carry nullable lemma ids (ambiguous keys are
 * stored, not skipped) and the key1 tier merges the accent-folded and
 * bare-letters indexes per key (docs/DECISIONS.md D17). */
export const INDEX_FORMAT = 'index-2';
export const FORM_LIMIT = 256;

/* The data surface the response builders need. The in-memory Engine
 * implements all three; the Phase 2 Worker implements them over
 * prefetched D1 rows (src/worker). Narrow interfaces keep the Worker
 * honest: parse can only read lookups, lemma only the dictionary. */
export interface ParseCore {
  lookup(token: string): LookupResult | null;
  morph(token: string, entry: DictEntry | null): MorphHint | null;
}
export interface LemmaCore {
  lemma(headword: string): DictEntry | null;
}
export interface StatsCore {
  stats(): { entries: number; forms: number; stems: number };
}

const GREEK_CHAR = /[\u0370-\u03FF\u1F00-\u1FFF]/;

export class ApiError extends Error {
  status: number;
  type: string;
  title: string;
  detail?: string;
  constructor(status: number, type: string, title: string, detail?: string) {
    super(title);
    this.status = status;
    this.type = type;
    this.title = title;
    this.detail = detail;
  }
}

export interface Candidate {
  lemma: string;
  pos: string;
  features: Features;
  gloss: { en: string };
  tier: 'exact' | 'key0' | 'key1' | 'ending';
  score: number;
}

export interface ParseResponse {
  form: string;
  normalized: string;
  candidates: Candidate[];
  meta: {
    engine: string;
    data: string;
    ambiguous: boolean;
    note?: string;
    generatedIn?: number;
  };
}

export interface LemmaResponse {
  lemma: string;
  stems: string[];
  pos: string;
  gloss: { en: string };
  rank: number;
  meta: { engine: string; data: string };
}

export interface VersionResponse {
  engine: string;
  data: string;
  indexFormat: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  versions: VersionResponse;
}

export function validateForm(form: string): string {
  const t = String(form ?? '').trim();
  if (!t) {
    throw new ApiError(400, 'https://greek-api/errors/bad-request',
      'Invalid form parameter', 'The form parameter must not be empty.');
  }
  if (Array.from(t).length > FORM_LIMIT) {
    throw new ApiError(400, 'https://greek-api/errors/bad-request',
      'Invalid form parameter',
      'The form parameter must not exceed ' + FORM_LIMIT + ' characters.');
  }
  if (!GREEK_CHAR.test(t)) {
    throw new ApiError(400, 'https://greek-api/errors/bad-request',
      'Invalid form parameter', 'The form parameter must contain Greek characters.');
  }
  return t;
}

/* Analyze one inflected form (GET /v1/parse). Never invents an
 * analysis: an undeterminable form returns empty candidates with
 * ambiguous=true. */
export function parse(engine: ParseCore, form: string, opts?: { max?: number }): ParseResponse {
  const t = validateForm(form);
  const max = Math.max(1, Math.min(20, opts && opts.max ? opts.max : 5));
  const t0 = performance.now();
  const normalized = normalizeForm(t);
  const res = engine.lookup(normalized);
  const candidates: Candidate[] = [];
  let ambiguous = true;
  let note: string | undefined;
  if (res) {
    const hint = engine.morph(normalized, res.entry);
    candidates.push({
      lemma: res.entry.lemma,
      pos: res.entry.pos,
      features: hint ? hint.f : {},
      gloss: { en: res.entry.gloss },
      tier: res.tier,
      score: res.score
    });
    ambiguous = false;
  } else {
    note = 'No dictionary entry or unambiguous ending reconstruction ' +
      'was found for this form; the API never guesses.';
  }
  const meta: ParseResponse['meta'] = {
    engine: ENGINE_VERSION,
    data: DATA_VERSION,
    ambiguous
  };
  if (note !== undefined) meta.note = note;
  meta.generatedIn = Math.round((performance.now() - t0) * 1000) / 1000;
  return { form: t, normalized, candidates: candidates.slice(0, max), meta };
}

/* Dictionary data for one lemma headword (GET /v1/lemma/{headword}). */
export function lemma(engine: LemmaCore, headword: string): LemmaResponse {
  const t = String(headword ?? '').trim();
  if (!t) {
    throw new ApiError(400, 'https://greek-api/errors/bad-request',
      'Invalid headword', 'The headword must not be empty.');
  }
  const e = engine.lemma(t);
  if (!e) {
    throw new ApiError(404, 'https://greek-api/errors/not-found',
      'Unknown lemma', 'No dictionary entry for this headword.');
  }
  return {
    lemma: e.lemma,
    stems: e.stems,
    pos: e.pos,
    gloss: { en: e.gloss },
    rank: e.rank,
    meta: { engine: ENGINE_VERSION, data: DATA_VERSION }
  };
}

export function version(): VersionResponse {
  return { engine: ENGINE_VERSION, data: DATA_VERSION, indexFormat: INDEX_FORMAT };
}

export function health(engine: StatsCore): HealthResponse {
  const s = engine.stats();
  return {
    status: s.entries > 0 ? 'ok' : 'degraded',
    versions: version()
  };
}
