/* d1.ts - the D1 access layer shared by the Worker and the FakeD1
 * tests. Every query the Worker issues is built here, so the tests
 * can pattern-match the exact same SQL (tests/fake-d1.ts) and the
 * query inventory stays visible in one place:
 *   - one forms query per parse (the four folded keys, one round trip)
 *   - one stems query per parse (all ending-tier probe stems at once)
 *   - one lemma query, one counts query
 * Free-tier rule (docs/ARCHITECTURE.md): a parse costs at most two
 * indexed D1 queries.
 * Code: MIT License. */

import { classOf } from './engine/data.ts';
import type { DictEntry } from './engine/types.ts';

export interface D1Result<T> { results: T[] }
export interface D1PreparedStatement {
  bind(...args: unknown[]): D1PreparedStatement;
  all<T>(): Promise<D1Result<T>>;
  first<T>(): Promise<T | null>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
}

/* Row shapes (column aliases are part of the contract with FakeD1). */
export interface FormKeyRow {
  key: string;
  tier: string;
  lemma_id: number | null;
  lemma: string | null;
  pos: string | null;
  gloss: string | null;
  stems: string | null;
}
export interface StemJoinRow {
  stem: string;
  kind: string;
  id: number;
  lemma: string;
  pos: string;
  gloss: string;
  stems: string;
}
export interface LemmaDbRow {
  id: number;
  lemma: string;
  pos: string;
  gloss: string;
  stems: string;
}
export interface CountRow { lemmas: number; forms: number; stems: number }

const inPh = (n: number): string => '(' + new Array(n).fill('?').join(', ') + ')';

export const FORMS_SQL = (n: number): string =>
  'SELECT f.key AS key, f.tier AS tier, f.lemma_id AS lemma_id, ' +
  'l.lemma AS lemma, l.pos AS pos, l.gloss AS gloss, l.stems AS stems ' +
  'FROM forms f LEFT JOIN lemmas l ON l.id = f.lemma_id WHERE f.key IN ' + inPh(n);

export const STEMS_SQL = (n: number): string =>
  'SELECT s.stem AS stem, s.kind AS kind, l.id AS id, l.lemma AS lemma, ' +
  'l.pos AS pos, l.gloss AS gloss, l.stems AS stems ' +
  'FROM stems s JOIN lemmas l ON l.id = s.lemma_id WHERE s.stem IN ' + inPh(n);

export const LEMMA_SQL =
  'SELECT id, lemma, pos, gloss, stems FROM lemmas WHERE lemma = ?';

export const COUNTS_SQL =
  'SELECT (SELECT COUNT(*) FROM lemmas) AS lemmas, ' +
  '(SELECT COUNT(*) FROM forms) AS forms, ' +
  '(SELECT COUNT(*) FROM stems) AS stems';

/* A joined row becomes a full dictionary entry: rank is the D1 id
 * minus one (ids are 1-based, engine ranks 0-based), and the POS
 * class tables are recomputed here - never stored - so validation in
 * the ending tier sees the same cls/bad data as the in-memory engine. */
export function rowToEntry(r: {
  id: number; lemma: string; pos: string; gloss: string; stems: string;
}): DictEntry {
  const e: DictEntry = {
    lemma: r.lemma,
    stems: r.stems.split('|'),
    pos: r.pos,
    gloss: r.gloss,
    rank: r.id - 1,
    derived: false
  };
  const co = classOf(e.pos);
  e.cls = co.cls;
  e.bad = co.bad;
  return e;
}
