-- 0001_init.sql - greek-api D1 schema (Phase 2).
--
-- The database is derived data: git (data/greek_core_dict.tsv +
-- src/index-data.ts) is the source of truth, and dist/forms-seed.sql
-- reseeds every table idempotently on each deploy (docs/DEPLOY.md).
--
-- lemmas.id is the 1-based frequency rank (engine ranks are 0-based).
-- forms keeps one row per (folded key, tier): an ambiguous key is
-- stored with lemma_id NULL so the worker reports ambiguous=true
-- instead of guessing. The key1 tier merges the accent-folded and
-- bare-letters indexes per key (src/index-data.ts, decision D17).
-- stems carries the ending-tier index; kind is n (noun), v (verb) or
-- m (middle-preferred verb).

CREATE TABLE IF NOT EXISTS lemmas (
  id INTEGER PRIMARY KEY,
  lemma TEXT NOT NULL UNIQUE,
  pos TEXT NOT NULL,
  gloss TEXT NOT NULL,
  stems TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS forms (
  key TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('exact', 'key0', 'key1')),
  lemma_id INTEGER,
  PRIMARY KEY (key, tier)
);

CREATE TABLE IF NOT EXISTS stems (
  stem TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('n', 'v', 'm')),
  lemma_id INTEGER NOT NULL,
  PRIMARY KEY (stem, kind, lemma_id)
);
