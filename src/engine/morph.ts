/* morph.ts - pure morphology hint (feature analysis for one token).
 *
 * Split out of engine.ts so the Cloudflare Worker (Phase 2) produces
 * the exact same features as the in-memory engine: the exact-form
 * tables and the ending scan are module data, independent of the
 * dictionary index. The Engine keeps a per-instance cache and
 * delegates here; the Worker calls morphHint() directly.
 * Code: MIT License. */

import { nfd, keyA, key0, bk } from './fold.ts';
import { EXACT, TABLES } from './morph-data.ts';
import { variants } from './ending.ts';
import type { DictEntry, MorphHint, Features } from './types.ts';

/* Exact-form morphology: fold the keys with keyA first, then key0 as
 * a fallback, so accent-only homonyms (ὁ article vs ὅ relative) keep
 * their distinct readings. */
const MDEX_A: Record<string, { cat: string; note: string; f: Features }> = Object.create(null);
const MDEX_0: Record<string, { cat: string; note: string; f: Features }> = Object.create(null);
for (const k of Object.keys(EXACT)) {
  const ka = keyA(k);
  if (MDEX_A[ka] === undefined) MDEX_A[ka] = EXACT[k];
}
for (const k of Object.keys(EXACT)) {
  const k0 = key0(k);
  if (MDEX_0[k0] === undefined) MDEX_0[k0] = EXACT[k];
}

/* Morphology hint for a token; entry = dictionary result (optional),
 * used to pick the right ending table. conf 2 = certain (exact table
 * or invariable); conf 1 = ending guess. end carries the matched
 * ending in its folded form (final ς is stored as σ, no dash)
 * for ending-scan hints, and an empty string for exact-table,
 * invariable and iota-subscript hints. */
export function morphHint(t: string, entry: DictEntry | null): MorphHint | null {
  const ex = MDEX_A[keyA(t)] || MDEX_0[key0(t)];
  if (ex) return { cat: ex.cat, note: ex.note, f: ex.f, conf: 2, end: '' };
  if (entry && /^(ADV|CONJ|PREP|PART|INTERJ)/.test(entry.pos)) {
    return { cat: 'invariable', note: 'invariable form', f: {}, conf: 2, end: '' };
  }
  const bare = bk(t);
  if (bare.length < 3) return null;
  /* subscript iota: contract 2 Sg. mid./pass. or Dat. Sg. */
  if (/\u0345/.test(nfd(t))) {
    if (entry && /^V-/.test(entry.pos)) {
      return { cat: 'verb', note: '2 Sg. pres. mid./pass. (contract)',
        f: { person: '2', number: 'singular', tense: 'present', voice: 'middle/passive', mood: 'indicative' }, conf: 1, end: '' };
    }
    if (entry && /^(N-|ADJ|PRON|NUM)/.test(entry.pos)) {
      return { cat: 'noun', note: 'Dat. Sg. (iota subscript)',
        f: { case: 'dative', number: 'singular' }, conf: 1, end: '' };
    }
  }
  let lists: string[];
  if (entry && /^V-/.test(entry.pos)) {
    lists = ['verb', 'sig', 'theta', 'verbMid', 'part', 'perf'];
  } else if (entry && /^(N-3|ADJ-3)/.test(entry.pos)) {
    lists = ['noun3', 'noun12'];
  } else if (entry && /^(N-|ADJ|PRON|NUM)/.test(entry.pos)) {
    lists = ['noun12', 'noun3'];
  } else {
    lists = ['noun12', 'verb'];
  }
  let vs = variants(bare);
  if (bare.charAt(0) === 'ε') {
    vs = vs.concat(vs.map((v) => v.slice(1)));
  }
  const out: { h: MorphHint; endLen: number }[] = [];
  const seen: Record<string, 1> = Object.create(null);
  for (const name of lists) {
    for (const rec of TABLES[name]) {
      const end = rec.end;
      if (!end) continue;
      for (const v of vs) {
        if (v.length > end.length && v.slice(-end.length) === end) {
          if (!seen[rec.note]) {
            seen[rec.note] = 1;
            out.push({
              h: {
                cat: (name === 'noun12' || name === 'noun3') ? 'noun' : 'verb',
                note: rec.note, f: rec.f, conf: 1, end: rec.end
              },
              endLen: end.length
            });
          }
          break;
        }
      }
    }
  }
  if (!out.length) return null;
  /* the longest matched ending is the most specific reading */
  out.sort((a, b) => b.endLen - a.endLen);
  return out[0].h;
}
