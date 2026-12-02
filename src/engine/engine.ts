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
 * Code: MIT License. */

import { nfd, keyA, key0, key1, bk, isV } from './fold.ts';
import { EXACT_EXTRA, PREVERBS, TEMPORAL, classOf, PRESENT_ONLY } from './data.ts';
import { EXACT, TABLES, TABLE_NAMES } from './morph-data.ts';
import type { DictEntry, LookupResult, MorphHint, Features, Tier } from './types.ts';

const AMB = { amb: true } as const;

interface Res { e: DictEntry; cov: number; len: number }

export interface EngineStats {
  entries: number;
  forms: number;
  stems: number;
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
  private mdexA: Record<string, { cat: string; note: string; f: Features }> = Object.create(null);
  private mdex: Record<string, { cat: string; note: string; f: Features }> = Object.create(null);
  private endN: [string, string, string, Features][] = [];
  private endV: [string, string, string, Features][] = [];
  private endAll: [string, string, string, Features][] = [];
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
    /* morphology: fold exact keys with keyA first, then key0 as a
     * fallback, so accent-only homonyms (ὁ article vs ὅ relative)
     * keep their distinct readings. */
    for (const k of Object.keys(EXACT)) {
      const ka = keyA(k);
      if (this.mdexA[ka] === undefined) this.mdexA[ka] = EXACT[k];
    }
    for (const k of Object.keys(EXACT)) {
      const k0 = key0(k);
      if (this.mdex[k0] === undefined) this.mdex[k0] = EXACT[k];
    }
    for (const name of TABLE_NAMES) {
      const list = TABLES[name].map((r): [string, string, string, Features] =>
        [name, r.note, r.end, r.f]);
      if (name === 'noun12' || name === 'noun3') this.endN = this.endN.concat(list);
      else this.endV = this.endV.concat(list);
    }
    this.endAll = this.endN.concat(this.endV);
    const byLen = (a: [string, string, string, Features], b: [string, string, string, Features]) =>
      b[2].length - a[2].length;
    this.endN.sort(byLen); this.endV.sort(byLen); this.endAll.sort(byLen);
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
  private hit(idx: Record<string, DictEntry>, stem: string): DictEntry | null {
    const e = idx[stem];
    return e || null;
  }

  /* res maps lemma -> {e, cov} with the best coverage kept. Coverage is
   * how much of the token the reconstruction explains (augment and
   * reduplication count double: one character plus a certified
   * morphological step). */
  private addRes(res: Record<string, Res>, e: DictEntry, cov: number, len: number): void {
    const cur = res[e.lemma];
    if (!cur || cov > cur.cov || (cov === cur.cov && len > cur.len)) {
      res[e.lemma] = { e, cov, len };
    }
  }

  /* ψ/ξ are stem-consonant + σ fusions: expand to try the unaspirated
   * pair (γραψα -> γραφ+σα, φραξαι -> φρακ+σαι). */
  private expand(c: string): string[] {
    const out = [c];
    if (c.indexOf('ψ') >= 0) {
      for (const r of ['π', 'β', 'φ']) out.push(c.split('ψ').join(r + 'σ'));
    }
    if (c.indexOf('ξ') >= 0) {
      for (const r of ['κ', 'γ', 'χ', 'σσ']) out.push(c.split('ξ').join(r + 'σ'));
    }
    return out;
  }

  private tryEnds(c: string, pfx: number, res: Record<string, Res>): void {
    const vs = this.expand(c);
    for (const v of vs) {
      for (const pair of this.endAll) {
        const tab = pair[0], end = pair[2];
        if (!end || v.length <= end.length || v.slice(-end.length) !== end) continue;
        /* an augment-stripped candidate cannot carry a present-only ending */
        if (pfx > 0 && PRESENT_ONLY[end]) continue;
        let stem = v.slice(0, -end.length);
        let e: DictEntry | null;
        if (tab === 'noun12' || tab === 'noun3') {
          e = this.hit(this.stemN, stem);
          /* Dat. Pl. -σι rebuilds the interstitial vowel: ανδρασι -> ανδρ. */
          if (!e && end === 'σι' && stem.length > 1 && isV(stem.charAt(stem.length - 1))) {
            e = this.hit(this.stemN, stem.slice(0, -1));
            if (e) stem = stem.slice(0, -1);
          }
        } else if (tab === 'verbMid') {
          /* middle endings prefer a middle paradigm: ἐργάζεται -> ἐργάζομαι */
          e = this.hit(this.stemVM, stem) || this.hit(this.stemV, stem);
        } else {
          e = this.hit(this.stemV, stem);
        }
        if (!e) continue;
        /* validation: the ending table must belong to the entry's class,
         * and the ending must be possible for its gender/declension. */
        if (e.cls && e.cls.indexOf(tab) < 0) continue;
        if (e.bad && e.bad.indexOf(end) >= 0) continue;
        /* a contracted -όω 3 Sg. (δηλό-ει -> δηλοῖ) fused its stem vowel
         * into the ending, so that reading explains one extra character. */
        const cb = (tab === 'verb' && end === 'οι' && e.pos === 'V-2') ? 1 : 0;
        this.addRes(res, e, stem.length + end.length + 2 * pfx + cb, stem.length);
      }
    }
  }

  private tier3(t: string): { e: DictEntry; cov: number } | null {
    const bare = bk(t);
    if (bare.length < 3) return null;
    const cands: { c: string; pfx: number }[] = [{ c: bare, pfx: 0 }];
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
           * κατέλαβεν -> ελαβεν as well as καταλαβεν, both reach λαμβάνω) */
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
    const noNoun = /\u0345/.test(nfd(t));
    const res: Record<string, Res> = Object.create(null);
    for (const cd of cands) this.tryEnds(cd.c, cd.pfx, res);
    /* Resolution: the reconstruction covering most of the token wins;
     * on a tie frequency decides only if the gap is clear (rank gap
     * >= 300), otherwise the form is genuinely ambiguous and stays
     * null - no guessing. A subscript iota certifies the 2 Sg.
     * contract middle reading, so middle entries get a small bonus
     * (τιμᾷ -> τιμάω). */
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
    return { e: { lemma: e.lemma, stems: e.stems, pos: e.pos, gloss: e.gloss,
      rank: e.rank, derived: true }, cov: best.cov };
  }

  /* ---- public lookups ----------------------------------------------- */

  /* Lookup a token; returns {entry, tier} or null (not found or
   * ambiguous - the honesty principle never guesses). */
  lookup(token: string): LookupResult | null {
    const t = String(token);
    const c = this.cacheDict.get(t);
    if (c !== undefined) return c;
    const r = this.lookupRun(t);
    this.cacheDict.set(t, r);
    return r;
  }

  private lookupRun(t: string): LookupResult | null {
    let e = this.idxA[keyA(t)];
    if (e !== undefined && e !== AMB) return { entry: e, tier: 'exact', score: 100 };
    e = this.idx0[key0(t)];
    if (e !== undefined && e !== AMB) return { entry: e, tier: 'key0', score: 80 };
    e = this.idx1[key1(t)];
    if (e !== undefined && e !== AMB) return { entry: e, tier: 'key1', score: 60 };
    e = this.idx2[bk(t)];
    if (e !== undefined && e !== AMB && bk(t).length >= 2) return { entry: e, tier: 'key1', score: 60 };
    const d = this.tier3(t);
    if (d) return { entry: d.e, tier: 'ending', score: d.cov };
    return null;
  }

  /* Morphology hint for a token; entry = dictionary result (optional),
   * used to pick the right ending table. conf 2 = certain (exact table
   * or invariable); conf 1 = ending guess. */
  morph(token: string, entry: DictEntry | null): MorphHint | null {
    const t = String(token);
    const c = this.cacheMorph.get(t + '\u0000' + (entry ? entry.lemma : ''));
    if (c !== undefined) return c;
    const r = this.morphRun(t, entry);
    this.cacheMorph.set(t + '\u0000' + (entry ? entry.lemma : ''), r);
    return r;
  }

  private morphRun(t: string, entry: DictEntry | null): MorphHint | null {
    const ex = this.mdexA[keyA(t)] || this.mdex[key0(t)];
    if (ex) return { cat: ex.cat, note: ex.note, f: ex.f, conf: 2 };
    if (entry && /^(ADV|CONJ|PREP|PART|INTERJ)/.test(entry.pos)) {
      return { cat: 'invariable', note: 'invariable form', f: {}, conf: 2 };
    }
    const bare = bk(t);
    if (bare.length < 3) return null;
    /* subscript iota: contract 2 Sg. mid./pass. or Dat. Sg. */
    if (/\u0345/.test(nfd(t))) {
      if (entry && /^V-/.test(entry.pos)) {
        return { cat: 'verb', note: '2 Sg. pres. mid./pass. (contract)',
          f: { person: '2', number: 'singular', tense: 'present', voice: 'middle/passive', mood: 'indicative' }, conf: 1 };
      }
      if (entry && /^(N-|ADJ|PRON|NUM)/.test(entry.pos)) {
        return { cat: 'noun', note: 'Dat. Sg. (iota subscript)',
          f: { case: 'dative', number: 'singular' }, conf: 1 };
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
    let variants = this.expand(bare);
    if (bare.charAt(0) === 'ε') {
      variants = variants.concat(variants.map((v) => v.slice(1)));
    }
    const out: { h: MorphHint; endLen: number }[] = [];
    const seen: Record<string, 1> = Object.create(null);
    for (const name of lists) {
      for (const rec of TABLES[name]) {
        const end = rec.end;
        if (!end) continue;
        for (const v of variants) {
          if (v.length > end.length && v.slice(-end.length) === end) {
            if (!seen[rec.note]) {
              seen[rec.note] = 1;
              out.push({
                h: {
                  cat: (name === 'noun12' || name === 'noun3') ? 'noun' : 'verb',
                  note: rec.note, f: rec.f, conf: 1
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
