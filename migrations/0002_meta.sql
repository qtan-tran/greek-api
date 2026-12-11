-- 0002_meta.sql - deploy bookkeeping (D20).
--
-- The deploy pipeline stores the sha256 of the seed it last applied
-- in this table. A deploy whose generated seed is byte-identical skips
-- the reseed entirely, so code-only deploys write ~2 rows instead of a
-- full reseed and stay inside the D1 free tier (100,000 rows written
-- per day; see docs/DEPLOY.md). Git is still the source of truth: the
-- hash only decides whether a reseed is needed.

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
