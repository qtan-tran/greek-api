/* engine.ts - the greek-api morphology core.
 *
 * Ported from the satzanalyse draft engine (Part 2) to erasable TS.
 * Pure module: no I/O, no globals; the dictionary TSV is passed to
 * createEngine(). Runs identically in Node and in a Cloudflare Worker.
 *
 * Tiered lookup (tier names locked to the API enum):
 *   exact  - keyA hit (accents kept, grave folded to acute)
 *   key0   - accents dropped, breathings/iota/diaeresis kept
 *   key1   - breathings/iota/diaeresis dropped too; the bare-letters
 *            index (bk) is reported as key1 as well
 *   ending - ending-stripped derivation (augment, preverb and
 *            reduplication reconstructed)
 * An ambiguous key at any tier yields null - never a guess.
 *
 * Phase 2 split: the tier-3 resolution lives in ending.ts and the
 * feature scan in morph.ts, both pure and shared with the D1-backed
 * Worker so both sides answer identically (parity locked by
 * tests/worker.test.ts). lookupWith() is the shared 4-step chain.
 * Code: MIT License. */

import { keyA, key0, key1, bk, isV } from './fold.ts';
import { EXACT_EXTRA, classOf } from './data.ts';
import { resolveEnding } from './ending.ts';
import { morphHint } from './morph.ts';
import type { DictEntry, LookupResult, MorphHint, Tier } from './types.ts';

const AMB = { amb: true } as const;

export interface EngineStats {
  entries: number;
  forms: number;
  stems: number;
}

/* The shared lookup chain. get(tier, key) answers with a DictEntry, or
 * null when the key is ambiguous, or undefined when no row exists.
 * The 'bk' tier is the bare-letters index (reported as key1); its hits
 * need at least two characters. ending(t) resolves the last tier. */
export type TierGetter =
  (tier: 'exact' | 'key0' | 'key1' | 'bk', key: string) => DictEntry | null | undefined;

export function lookupWith(
  t: string,
  get: TierGetter,
  ending: (t: string) => { entry: DictEntry; cov: number } | null
): LookupResult | null {
  let e = get('exact', keyA(t));
  if (e) return { entry: e, tier: 'exact', score: 100 };
  e = get('key0', key0(t));
  if (e) return { entry: e, tier: 'key0', score: 80 };
  e = get('key1', key1(t));
  if (e) return { entry: e, tier: 'key1', score: 60 };
  const kb = bk(t);
  e = get('bk', kb);
  if (e && kb.length >= 2) return { entry: e, tier: 'key1', score: 60 };
  const d = ending(t);
  if (d) return { entry: d.entry, tier: 'ending', score: d.cov };
  return null;
}

export class Engine {
  private entries: DictEntry[] = [];
  private byLemma: Record<string, DictEntry> = Object.create(null);
  private idxA: Record<string, DictEntry | typeof AMB> = Object.create(null);
  private idx0: Record<string, DictEntry | typeof AMB> = Object.create(null);
  private idx1: Record<string, DictEntry | typeof AMB> = Object.create(null);
  private idx2: Record<string, DictEntry | typeof AMB> = Object.create(null);
  private stemN: Record<string, DictEntry> = Object.create(null);
  private stemV: Record<string, DictEntry> = Object.create(null);
  private stemVM: Record<string, DictEntry> = Object.create(null);
  private cacheDict: Map<string, LookupResult | null> = new Map();
  private cacheMorph: Map<string, MorphHint | null> = new Map();

  constructor(tsv: string) {
    for (const line of tsv.split('\n')) {
      if (!line) continue;
      const c = line.split('\t');
      if (c.length !== 4) continue;
      const e: DictEntry = {
        lemma: c[0], stems: c[1].split('|'), pos: c[2], gloss: c[3],
        derived: false, rank: this.entries.length
      };
      this.entries.push(e);
      this.byLemma[e.lemma] = e;
      this.claim(this.idxA, keyA(e.lemma), e);
      this.claim(this.idx0, key0(e.lemma), e);
      this.claim(this.idx1, key1(e.lemma), e);
      this.claim(this.idx2, bk(e.lemma), e);
      this.indexEntry(e);
    }
    for (const f of Object.keys(EXACT_EXTRA)) {
      const t = this.byLemma[EXACT_EXTRA[f]];
      if (t) { this.claimIfFree(this.idxA, keyA(f), t); this.claimIfFree(this.idx0, key0(f), t); }
    }
  }

  /* ---- index helpers ----------------------------------------------- */
  private claim(idx: Record<string, DictEntry | typeof AMB>, k: string, e: DictEntry): void {
    if (idx[k] === undefined) idx[k] = e;
    else if (idx[k] !== AMB && (idx[k] as DictEntry).lemma !== e.lemma) idx[k] = AMB;
  }
  private claimIfFree(idx: Record<string, DictEntry | typeof AMB>, k: string, e: DictEntry): void {
    if (idx[k] === undefined) idx[k] = e;
  }
  /* Stem claims resolve by frequency instead of going AMB: the TSV is
   * sorted by corpus frequency (rank = row order), so when two entries
   * share a folded stem the more frequent lemma wins. Lemma keys
   * (tiers exact..key1) stay strictly AMB: a wrong lemma guess is
   * worse than no hit (honesty principle). */
  private stemClaim(idx: Record<string, DictEntry>, k: string, e: DictEntry): void {
    const c = idx[k];
    if (c === undefined || (c.lemma !== e.lemma && e.rank < c.rank)) idx[k] = e;
  }

  private indexEntry(e: DictEntry): void {
    const co = classOf(e.pos);
    e.cls = co.cls;
    e.bad = co.bad;
    const noun = co.cls !== undefined && /^(N-|ADJ|PRON|NUM)/.test(e.pos) && e.pos !== 'N-ART';
    const verb = /^V-/.test(e.pos);
    const med = /μαι$/.test(bk(e.lemma));
    e.med = med;
    for (const s of e.stems) {
      const k = bk(s);
      if (noun) this.stemClaim(this.stemN, k, e);
      if (verb) {
        this.stemClaim(this.stemV, k, e);
        if (med) this.stemClaim(this.stemVM, k, e);
      }
    }
    if (!noun && !verb) return;
    const bl = bk(e.lemma);
    /* -μα neuters (σῶμα, πρᾶγμα, δέρμα) add the syncopated stem +τ */
    if (noun && /μα$/.test(bl)) this.stemClaim(this.stemN, bl + 'τ', e);
    /* -ις nouns keep the stem with the final sigma dropped (πολισ ->
     * πολι), so πόλιν resolves over the similar stem of πολύς. */
    if (noun && /ισ$/.test(bl)) this.stemClaim(this.stemN, bl.slice(0, -1), e);
    /* vowel-final noun lemmas index the lemma body (γῆ -> "γη"),
     * covering movable-ν forms like γῆν. */
    if (noun && isV(bl.charAt(bl.length - 1))) this.stemClaim(this.stemN, bl, e);
    /* lemmas whose stems column repeats the lemma (αὐτός, pronouns)
     * index the -ος/-ον stripped body so obliques claim them back. */
    if (noun && /οσ$/.test(bl)) this.stemClaim(this.stemN, bl.slice(0, -2), e);
    if (noun && /ον$/.test(bl)) this.stemClaim(this.stemN, bl.slice(0, -2), e);
    /* contract verbs: index the stem minus its final vowel (τιμα ->
     * τιμ) and the lengthened grades (τιμη, τιμω). */
    if (verb) {
      for (const s of e.stems) {
        const k = bk(s);
        if (k.length > 1 && isV(k.charAt(k.length - 1))) {
          this.stemClaim(this.stemV, k.slice(0, -1), e);
          this.stemClaim(this.stemV, k.slice(0, -1) + 'η', e);
          this.stemClaim(this.stemV, k.slice(0, -1) + 'ω', e);
          if (med) this.stemClaim(this.stemVM, k.slice(0, -1), e);
        }
      }
    }
  }

  /* ---- tier 3: ending-stripping ------------------------------------ */
  private tier3(t: string): { entry: DictEntry; cov: number } | null {
    return resolveEnding(t, (cand) => {
      for (const p of cand.probes) {
        const idx = p.kind === 'n' ? this.stemN : p.kind === 'v' ? this.stemV : this.stemVM;
        const e = idx[p.stem];
        if (e) return { e, stemLen: p.stem.length };
      }
      return null;
    });
  }

  /* ---- public lookups ----------------------------------------------- */

  /* Lookup a token; returns {entry, tier} or null (not found or
   * ambiguous - the honesty principle never guesses). */
  lookup(token: string): LookupResult | null {
    const t = String(token);
    const c = this.cacheDict.get(t);
    if (c !== undefined) return c;
    const r = lookupWith(t, (tier, key) => {
      const idx = tier === 'exact' ? this.idxA : tier === 'key0' ? this.idx0
        : tier === 'key1' ? this.idx1 : this.idx2;
      const v = idx[key];
      return v === AMB ? null : v;
    }, (t2) => this.tier3(t2));
    this.cacheDict.set(t, r);
    return r;
  }

  /* Morphology hint for a token; entry = dictionary result (optional),
   * used to pick the right ending table. conf 2 = certain (exact table
   * or invariable); conf 1 = ending guess. */
  morph(token: string, entry: DictEntry | null): MorphHint | null {
    const t = String(token);
    const ck = t + '\u0000' + (entry ? entry.lemma : '');
    const c = this.cacheMorph.get(ck);
    if (c !== undefined) return c;
    const r = morphHint(t, entry);
    this.cacheMorph.set(ck, r);
    return r;
  }

  /* Dictionary entry for a lemma headword (exact, NFC). */
  lemma(headword: string): DictEntry | null {
    return this.byLemma[String(headword).normalize('NFC')] || null;
  }

  stats(): EngineStats {
    return {
      entries: this.entries.length,
      forms: Object.keys(this.idxA).length,
      stems: Object.keys(this.stemN).length + Object.keys(this.stemV).length +
        Object.keys(this.stemVM).length
    };
  }

  /* Raw index maps, for index-gen precompute (P2 seeds D1 from these). */
  rawIndexes() {
    return {
      entries: this.entries,
      idxA: this.idxA, idx0: this.idx0, idx1: this.idx1, idx2: this.idx2,
      stemN: this.stemN, stemV: this.stemV, stemVM: this.stemVM
    };
  }
}
