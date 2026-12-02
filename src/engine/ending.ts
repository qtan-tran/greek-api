/* ending.ts - pure tier-3 (ending-stripping) reconstruction logic.
 *
 * Split out of engine.ts so the Cloudflare Worker (Phase 2) runs the
 * exact same resolution over D1-backed stem lookups: the Engine passes
 * its in-memory indexes, the Worker passes a batched D1 map, and both
 * call resolveEnding(). Parity by construction; tests/worker.test.ts
 * locks it against the in-memory engine over the whole dictionary.
 *
 * Pipeline: stemCandidates() rebuilds likely historical stems from the
 * bare letters (movable nu, augment, temporal augment, preverb drop,
 * perfect reduplication), endingCandidates() pairs every candidate with
 * every matching ending table entry, and resolveEnding() turns the hits
 * of a stem-lookup callback into one answer or an honest null.
 * Code: MIT License. */

import { nfd, bk, isV } from './fold.ts';
import { PREVERBS, TEMPORAL, PRESENT_ONLY } from './data.ts';
import { TABLES, TABLE_NAMES } from './morph-data.ts';
import type { DictEntry, Features } from './types.ts';

interface Pair { tab: string; note: string; end: string; f: Features }

/* Ending tables, longest ending first (the longest match is the most
 * specific reading). Shared by every caller. */
const END_N: Pair[] = [];
const END_V: Pair[] = [];
for (const name of TABLE_NAMES) {
  const list: Pair[] = TABLES[name].map((r) => ({ tab: name, note: r.note, end: r.end, f: r.f }));
  if (name === 'noun12' || name === 'noun3') END_N.push(...list);
  else END_V.push(...list);
}
const END_ALL: Pair[] = END_N.concat(END_V);
const byLen = (a: Pair, b: Pair): number => b.end.length - a.end.length;
END_N.sort(byLen);
END_V.sort(byLen);
END_ALL.sort(byLen);

/* psi/xi are stem-consonant + sigma fusions: expand to try the
 * unaspirated pair (γραψα -> γραφ+σα, φραξαι -> φρακ+σαι). */
export function variants(c: string): string[] {
  const out = [c];
  if (c.indexOf('ψ') >= 0) {
    for (const r of ['π', 'β', 'φ']) out.push(c.split('ψ').join(r + 'σ'));
  }
  if (c.indexOf('ξ') >= 0) {
    for (const r of ['κ', 'γ', 'χ', 'σσ']) out.push(c.split('ξ').join(r + 'σ'));
  }
  return out;
}

/* Historical-stem candidates for a bare-letter form. pfx counts the
 * certified morphological prefix steps (augment, reduplication). */
export interface StemCand { c: string; pfx: number }

export function stemCandidates(bare: string): StemCand[] {
  const cands: StemCand[] = [{ c: bare, pfx: 0 }];
  /* movable nu (πολεσιν -> πολεσι): only after a vowel */
  if (bare.length > 3 && bare.charAt(bare.length - 1) === 'ν' &&
      isV(bare.charAt(bare.length - 2))) {
    cands.push({ c: bare.slice(0, -1), pfx: 0 });
  }
  /* simple augment */
  if (bare.charAt(0) === 'ε' && bare.length > 3) cands.push({ c: bare.slice(1), pfx: 1 });
  /* temporal augment (lengthened initial vowel) */
  for (const [from, to] of TEMPORAL) {
    if (bare.slice(0, from.length) === from) {
      cands.push({ c: to + bare.slice(from.length), pfx: 1 });
    }
  }
  /* augment after a preverb: drop it, or restore a contract vowel */
  for (const pv of PREVERBS) {
    if (bare.slice(0, pv.length) === pv && bare.length > pv.length + 1) {
      const rest = bare.slice(pv.length);
      if (isV(rest.charAt(0))) {
        /* drop the augment, or drop preverb + augment (simplex:
         * κατελαβεν reaches λαμβάνω both as καταλαβεν and ελαβεν) */
        cands.push({ c: pv + rest.slice(1), pfx: 0 });
        cands.push({ c: rest.slice(1), pfx: 0 });
      }
    }
    if (pv.length >= 3 && isV(pv.charAt(pv.length - 1))) {
      const sh = pv.slice(0, -1);
      if (bare.slice(0, sh.length) === sh && bare.length > sh.length + 1 &&
          isV(bare.charAt(sh.length))) {
        cands.push({ c: pv + bare.slice(sh.length + 1), pfx: 0 });
        cands.push({ c: bare.slice(sh.length + 1), pfx: 0 });
      }
    }
  }
  /* perfect reduplication: λε-λυ-κα -> λυ-κα */
  if (bare.length > 2 && !isV(bare.charAt(0)) && bare.charAt(0) === bare.charAt(2)) {
    cands.push({ c: bare.slice(2), pfx: 2 });
  }
  return cands;
}

export type StemKind = 'n' | 'v' | 'm';

/* One stem probe: a folded stem plus the index kind that answers it.
 * Probes are ordered: the first hit wins (middle endings prefer the
 * middle paradigm; the dative plural -σι rebuilds the interstitial
 * vowel only when the plain stem misses). */
export interface StemProbe { stem: string; kind: StemKind }

export interface EndingCand {
  probes: StemProbe[];
  tab: string;
  end: string;
  pfx: number;
}

export function endingCandidates(bare: string): EndingCand[] {
  const out: EndingCand[] = [];
  for (const cd of stemCandidates(bare)) {
    for (const v of variants(cd.c)) {
      for (const pair of END_ALL) {
        const tab = pair.tab, end = pair.end;
        if (!end || v.length <= end.length || v.slice(-end.length) !== end) continue;
        /* an augment-stripped candidate cannot carry a present-only ending */
        if (cd.pfx > 0 && PRESENT_ONLY[end]) continue;
        const stem = v.slice(0, -end.length);
        let probes: StemProbe[];
        if (tab === 'noun12' || tab === 'noun3') {
          probes = [{ stem, kind: 'n' }];
          /* Dat. Pl. -σι rebuilds the interstitial vowel: ανδρασι -> ανδρ */
          if (end === 'σι' && stem.length > 1 && isV(stem.charAt(stem.length - 1))) {
            probes.push({ stem: stem.slice(0, -1), kind: 'n' });
          }
        } else if (tab === 'verbMid') {
          probes = [{ stem, kind: 'm' }, { stem, kind: 'v' }];
        } else {
          probes = [{ stem, kind: 'v' }];
        }
        out.push({ probes, tab, end, pfx: cd.pfx });
      }
    }
  }
  return out;
}

/* Every distinct stem the resolution could probe for a token, so a
 * D1-backed caller can fetch them all in one batched query. */
export function probeStems(t: string): string[] {
  const bare = bk(t);
  if (bare.length < 3) return [];
  const set = new Set<string>();
  for (const cand of endingCandidates(bare)) {
    for (const p of cand.probes) set.add(p.stem);
  }
  return [...set];
}

export interface EndingHit { e: DictEntry; stemLen: number }
export interface EndingResult { entry: DictEntry; cov: number }

interface Res { e: DictEntry; cov: number; len: number }

function addRes(res: Record<string, Res>, e: DictEntry, cov: number, len: number): void {
  const cur = res[e.lemma];
  if (!cur || cov > cur.cov || (cov === cur.cov && len > cur.len)) {
    res[e.lemma] = { e, cov, len };
  }
}

/* Resolve the ending tier for one token. hit() answers one candidate
 * with a dictionary entry (and the stem length that explained it) or
 * null. Resolution rules, shared by the Engine and the Worker:
 *   - the ending table must belong to the entry's POS class, and the
 *     ending must be possible for its gender/declension;
 *   - coverage = stem + ending + 2 x augment credit (+1 for a fused
 *     contract vowel in the -οι reading);
 *   - the reconstruction covering most of the token wins; on a tie
 *     frequency decides only if the rank gap is >= 300, otherwise the
 *     form is genuinely ambiguous and the answer is null - no guessing;
 *   - a subscript iota certifies the contract middle reading, so verb
 *     entries get a small bonus (τιμᾷ -> τιμάω).
 * The returned entry is a derived copy (derived: true). */
export function resolveEnding(t: string, hit: (cand: EndingCand) => EndingHit | null): EndingResult | null {
  const bare = bk(t);
  if (bare.length < 3) return null;
  const res: Record<string, Res> = Object.create(null);
  for (const cand of endingCandidates(bare)) {
    const h = hit(cand);
    if (!h) continue;
    const e = h.e;
    if (e.cls && e.cls.indexOf(cand.tab) < 0) continue;
    if (e.bad && e.bad.indexOf(cand.end) >= 0) continue;
    /* a contracted -όω 3 Sg. (δηλό-ει -> δηλοῖ) fused its stem vowel
     * into the ending, so that reading explains one extra character. */
    const cb = (cand.tab === 'verb' && cand.end === 'οι' && e.pos === 'V-2') ? 1 : 0;
    addRes(res, e, h.stemLen + cand.end.length + 2 * cand.pfx + cb, h.stemLen);
  }
  const noNoun = /\u0345/.test(nfd(t));
  const list: Res[] = [];
  for (const k of Object.keys(res)) list.push(res[k]);
  if (!list.length) return null;
  if (noNoun) {
    for (const r of list) if (/^V-/.test(r.e.pos)) r.cov += 1;
  }
  list.sort((a, b) => (b.cov - a.cov) || (a.e.rank - b.e.rank));
  const best = list[0];
  if (list.length > 1 && list[1].cov === best.cov &&
      list[1].e.rank - best.e.rank < 300) return null;
  const e = best.e;
  return {
    entry: { lemma: e.lemma, stems: e.stems, pos: e.pos, gloss: e.gloss,
      rank: e.rank, derived: true },
    cov: best.cov
  };
}
