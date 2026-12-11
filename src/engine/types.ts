/* types.ts - shared engine types. Erasable TS only. */

export type Person = '1' | '2' | '3';
export type Number = 'singular' | 'dual' | 'plural';
export type Case = 'nominative' | 'genitive' | 'dative' | 'accusative' | 'vocative';
export type Gender = 'masculine' | 'feminine' | 'neuter';
export type Tense = 'present' | 'imperfect' | 'future' | 'aorist' | 'perfect' | 'pluperfect';
export type Voice = 'active' | 'middle' | 'passive' | 'middle/passive';
export type Mood = 'indicative' | 'subjunctive' | 'optative' | 'imperative' | 'infinitive' | 'participle';

export interface Features {
  person?: Person;
  number?: Number;
  case?: Case;
  gender?: Gender;
  tense?: Tense;
  voice?: Voice;
  mood?: Mood;
}

/* Tier names locked to the API enum (docs/DECISIONS.md).
 * The bare-letters index (bk) is reported as "key1": it is the same
 * accent/breathing-insensitive family, one step stricter. */
export type Tier = 'exact' | 'key0' | 'key1' | 'ending';

export interface DictEntry {
  lemma: string;
  stems: string[];
  pos: string;
  gloss: string;
  rank: number;
  derived: boolean;
  /* internal index helpers */
  cls?: string[];
  bad?: string[];
  med?: boolean;
}

export interface LookupResult {
  entry: DictEntry;
  tier: Tier;
  /* score: exact=100, key0=80, key1=60, ending=characters of the
   * reconstruction explained (stem + ending + 2 x augment credit). */
  score: number;
}

export interface MorphHint {
  cat: string;
  note: string;
  f: Features;
  conf: 1 | 2;
  /* the matched ending in its folded form (final ς stored as
   * σ, as the ending tables hold it; no leading dash) when the
   * hint came from the ending scan; '' for exact-table, invariable
   * and iota-subscript hints (D21). */
  end: string;
}
