/* fake-d1.ts - an in-memory D1Database for the Worker tests.
 *
 * Implements exactly the query shapes src/d1.ts builds (the SQL is
 * pattern-matched, not parsed) over the index produced by
 * buildIndex(), so tests/worker.test.ts proves the D1-backed Worker
 * and the in-memory Engine answer identically on real data.
 * Code: MIT License. */

import {
  FORMS_SQL, STEMS_SQL, LEMMA_SQL, COUNTS_SQL,
  type D1Database, type D1PreparedStatement, type D1Result,
  type FormKeyRow, type StemJoinRow, type LemmaDbRow, type CountRow
} from '../src/d1.ts';
import type { IndexData } from '../src/index-data.ts';

interface LemmaRec { id: number; lemma: string; pos: string; gloss: string; stems: string }

export class FakeD1 implements D1Database {
  private lemmas = new Map<number, LemmaRec>();
  private byLemmaText = new Map<string, LemmaRec>();
  private forms = new Map<string, Map<string, number | null>>();
  private stems = new Map<string, Map<string, number>>();

  static fromIndex(ix: IndexData): FakeD1 {
    const db = new FakeD1();
    for (const [rank, lemma, pos, gloss, stems] of ix.lemmas) {
      const rec: LemmaRec = { id: rank + 1, lemma, pos, gloss, stems };
      db.lemmas.set(rec.id, rec);
      db.byLemmaText.set(rec.lemma, rec);
    }
    for (const [key, tier, rank] of ix.forms) {
      let byTier = db.forms.get(key);
      if (!byTier) { byTier = new Map(); db.forms.set(key, byTier); }
      byTier.set(tier, rank === null ? null : rank + 1);
    }
    for (const [stem, rank, kind] of ix.stems) {
      let byKind = db.stems.get(stem);
      if (!byKind) { byKind = new Map(); db.stems.set(stem, byKind); }
      byKind.set(kind, rank + 1);
    }
    return db;
  }

  /* row totals, mirroring SELECT COUNT(*) */
  private formRowCount(): number {
    let n = 0;
    for (const byTier of this.forms.values()) n += byTier.size;
    return n;
  }
  private stemRowCount(): number {
    let n = 0;
    for (const byKind of this.stems.values()) n += byKind.size;
    return n;
  }

  prepare(sql: string): D1PreparedStatement {
    const self = this;
    let args: unknown[] = [];
    const stmt: D1PreparedStatement = {
      bind(...a: unknown[]): D1PreparedStatement {
        args = a;
        return stmt;
      },
      async all<T>(): Promise<D1Result<T>> {
        return { results: self.run(sql, args) as T[] };
      },
      async first<T>(): Promise<T | null> {
        const rows = self.run(sql, args);
        return (rows[0] as T) ?? null;
      }
    };
    return stmt;
  }

  private run(sql: string, args: unknown[]): unknown[] {
    const expect = (n: number): void => {
      const ph = (sql.match(/\?/g) ?? []).length;
      if (ph !== n || args.length !== n) {
        throw new Error('FakeD1: placeholder/argument mismatch in: ' + sql);
      }
    };
    if (sql === COUNTS_SQL) {
      return [{ lemmas: this.lemmas.size, forms: this.formRowCount(), stems: this.stemRowCount() }];
    }
    if (sql === LEMMA_SQL) {
      expect(1);
      const rec = this.byLemmaText.get(String(args[0]));
      return rec ? [rec] : [];
    }
    if (sql.startsWith(FORMS_SQL(1).slice(0, 12)) && sql.includes('FROM forms')) {
      return this.formsRows(args.map(String));
    }
    if (sql.startsWith(STEMS_SQL(1).slice(0, 12)) && sql.includes('FROM stems')) {
      return this.stemsRows(args.map(String));
    }
    throw new Error('FakeD1: unsupported SQL: ' + sql);
  }

  private formsRows(keys: string[]): FormKeyRow[] {
    const out: FormKeyRow[] = [];
    for (const key of keys) {
      const byTier = this.forms.get(key);
      if (!byTier) continue;
      for (const [tier, id] of byTier) {
        const rec = id === null ? undefined : this.lemmas.get(id);
        out.push({
          key, tier, lemma_id: id ?? null,
          lemma: rec?.lemma ?? null, pos: rec?.pos ?? null,
          gloss: rec?.gloss ?? null, stems: rec?.stems ?? null
        });
      }
    }
    return out;
  }

  private stemsRows(stems: string[]): StemJoinRow[] {
    const out: StemJoinRow[] = [];
    for (const stem of stems) {
      const byKind = this.stems.get(stem);
      if (!byKind) continue;
      for (const [kind, id] of byKind) {
        const rec = this.lemmas.get(id);
        if (!rec) continue;
        out.push({
          stem, kind, id: rec.id, lemma: rec.lemma,
          pos: rec.pos, gloss: rec.gloss, stems: rec.stems
        });
      }
    }
    return out;
  }
}
