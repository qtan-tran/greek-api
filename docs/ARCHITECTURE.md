# Architecture

## Stack

- TypeScript with erasable-only syntax (native type stripping), Node >= 22.18 for tests and build tooling.
- Zero runtime dependencies. The Worker, the test suite, and the build programs use only the standard library.
- Cloudflare free tier: Workers + D1 + static assets. Deployment via wrangler in GitHub Actions (`.github/workflows/deploy.yml`).

## Layers

| Layer | Path | Runs where | Responsibility |
|---|---|---|---|
| Engine | `src/engine` | Node (tests, index-gen) and Worker | Pure functions, no I/O: NFC normalization, folding, 4-tier lookup, ranking |
| Index generator | `src/index-data.ts`, `src/index-gen.ts` | Node, inside CI | Reads `data/greek_core_dict.tsv`, produces the precomputed index and the D1 seed |
| Worker | `src/worker`, `src/d1.ts`, `src/api.ts` | Cloudflare Workers | Request routing, batched indexed D1 queries, cache headers, problem-details errors |
| Docs site | `public/` | Browser (static assets) | Landing page with a live parse demo plus the served `openapi.json` copy |
| Client bundle | `public/bundle/` | Browser (static assets) | ES module build of the engine plus the dictionary TSV; clients build the index in the browser |

## Lookup tiers (ported baseline)

The engine resolves a surface form through ordered tiers, stopping at the first tier that yields candidates:

1. **exact**: accent-exact match (grave normalized to acute).
2. **key0**: pitch accents stripped, breathings and iota subscript kept.
3. **key1**: breathings and iota subscript also stripped.
4. **key2 + ending strip**: bare key compared against stem tables (gate: minimum 2 characters).

Ranking within a tier follows the coverage score `stem.length + ending.length + 2 * prefix`, with a frequency-rank gap of at least 300 as a tie-break. Forms that remain ambiguous resolve to empty candidates plus an `ambiguous` flag (D9).

## The 10 ms rule

The Cloudflare free plan allows 10 ms of CPU per Worker request. The baseline browser engine needs roughly 75 ms to build its in-memory index, so the worker never builds indexes at request time. Instead, CI runs `index-gen` to precompute a folded forms table, and a request performs only NFC normalization plus at most two batched indexed D1 queries (well under 1 ms of CPU).

## Engine and Worker share the resolution code

Phase 2 splits the engine so the Worker cannot drift from the in-memory core:

```text
src/engine/ending.ts   pure tier-3 logic: candidates, probes, resolveEnding()
src/engine/morph.ts     pure feature scan: morphHint()
src/engine/engine.ts   in-memory indexes + lookupWith() (the 4-step chain)
```

The Worker prefetched core (`src/worker/core.ts`) answers `lookupWith()` and `resolveEnding()` from prefetched D1 rows using the same pure functions, so responses are identical by construction. `tests/worker.test.ts` locks this: the D1-backed core must produce the same entry, tier, score and features as the Engine for every lemma, every folded form key and every stem in the dictionary.

## Free-tier budget

| Resource | Free tier | greek-api worst case |
|---|---|---|
| Worker requests | 100,000/day | Bound by design: flagship consumers use the bundle |
| Worker CPU | 10 ms/request | < 1 ms (NFC + indexed D1 reads) |
| D1 row reads | 5,000,000/day | <= 2 queries and a few rows per parse, so at most ~300,000/day at the full request cap (~6%) |
| D1 row writes | 100,000/day | Conditional reseed (D20): code-only deploys ~2 rows; a dictionary change rewrites all rows once (72,000-85,000 with index writes), at most one per day |
| Static assets | Unmetered | Docs site + client bundle live here |

Quota usage is checked monthly in the Cloudflare analytics dashboard (routine in `docs/DEPLOY.md`). The D1 read quota is never the binding constraint: the worker request cap is reached first.

## Data flow

```mermaid
flowchart LR
  tsv["data/greek_core_dict.tsv (git)"] --> gen["index-gen (Node, CI)"]
  gen --> d1["D1: lemmas + forms + stems (reseeded each deploy)"]
  gen --> wrk["wrangler deploy (Worker)"]
  req["GET /v1/parse"] --> nfc["NFC normalize + fold"]
  nfc --> q["2 batched D1 queries (form keys, probe stems)"]
  q --> rank["pure resolution + JSON response"]
```

## D1 schema (`migrations/0001_init.sql`)

```sql
CREATE TABLE lemmas (
  id INTEGER PRIMARY KEY,      -- 1-based frequency rank (engine ranks are 0-based)
  lemma TEXT NOT NULL UNIQUE,
  pos TEXT NOT NULL,
  gloss TEXT NOT NULL,
  stems TEXT NOT NULL          -- '|'-joined stem list
);

CREATE TABLE forms (
  key TEXT NOT NULL,           -- folded surface form
  tier TEXT NOT NULL,          -- exact | key0 | key1 (the bare-letters rows are merged into key1)
  lemma_id INTEGER,            -- NULL = ambiguous key: the worker reports ambiguous=true
  PRIMARY KEY (key, tier)
);

CREATE TABLE stems (
  stem TEXT NOT NULL,          -- folded stem for the ending tier
  kind TEXT NOT NULL,          -- n (noun), v (verb), m (middle-preferred verb)
  lemma_id INTEGER NOT NULL,
  PRIMARY KEY (stem, kind, lemma_id)
);
```

Ambiguous keys are stored, not skipped: a `NULL` `lemma_id` lets the worker distinguish "ambiguous at this tier" (fall through to the next tier) from "no row". The `key1` tier merges the accent-folded and bare-letters indexes per key with engine lookup precedence (D17), so one row answers both steps. POS class tables are never stored in D1: the worker recomputes them from the POS code, exactly like the engine.

## Porting notes (baseline: satzanalyse Part 2)

The engine is a port of the satzanalyse Part 2 engine (186/186 tests passing, 50/50 dictionary hit rate on the John 1:1-5 + Xenophon probe), not a rewrite. Rules already paid for and preserved:

- Every ending or pattern compared against a folded string is written with sigma. Folding maps final ς to σ, so patterns written with ς never match (the ς/σ bug).
- Input is NFC-normalized at the entry point; NFD pastes must resolve identically.
- Tier-3 guard: `bare.length < 3` rejects degenerate keys.
- EXACT_EXTRA entries: oblique article forms, elisions, the εἰμί family, οἶσθα, φημί, the ἔλαβον family.
- OVERRIDES for irregular stem sets: δίδωμι, τίθημι, ἵστημι, λαμβάνω.
- POS codes are Perseus-style and select the ending tables; stem collision across lemmas resolves by frequency rank.
- Tier names are locked to the API enum: tiers 1-3 report `exact`, `key0`, `key1`; tier 4 (key2 plus ending strip) reports `ending`. The TypeScript port must emit exactly these values, and the enum in `schemas/parse-response.schema.json` is the contract.
- Indeclinable forms are a first-class case: adverbs, particles, prepositions, and interjections (including the stemless ᾗ) return a `features` object that validates against the schema, without tense or mood fields.
- Known limits are documented in `docs/ACCURACY.md`, not hidden in code.

## P1 implementation (landed)

Module layout (all erasable TypeScript, zero dependencies):

```text
src/engine/fold.ts       Unicode keys: nfd, keyA, key0, key1, bk, normalizeForm
src/engine/data.ts       editorial forms (EXACT_EXTRA), preverbs, POS classes
src/engine/morph-data.ts exact morphology + 8 ending tables with structured features
src/engine/engine.ts     Engine class: index build, tiered lookup (lookupWith)
src/engine/types.ts      shared types (Features, Tier, DictEntry, ...)
src/api.ts               v1 response builders: parse, lemma, version, health
src/index-gen.ts         CI precompute: data/*.tsv -> dist/ artifacts
```

Tier reporting per `docs/DECISIONS.md` D12: keyA = `exact`, key0 = `key0`, key1 = `key1`, the bare-letters index also reports `key1`, the ending reconstruction reports `ending`. Scores: 100/80/60 for the key tiers, reconstruction coverage for `ending`.

## P2 implementation

```text
src/engine/ending.ts      pure tier-3 resolution (shared Engine/Worker)
src/engine/morph.ts       pure feature scan (shared Engine/Worker)
src/index-data.ts         buildIndex() + toSeedSql(): the index and its D1 seed
src/d1.ts                 D1 types, the four query builders, rowToEntry()
src/worker/core.ts        prefetch (2 batched queries) + the synchronous Core adapter
src/worker/index.ts       fetch handler: routes, CORS, cache headers, problem errors
migrations/0001_init.sql  D1 schema
public/index.html         docs site (static assets, unmetered)
public/openapi.json       byte-identical copy of the root spec (test-locked)
.github/workflows/deploy.yml  tests -> index-gen -> schema + seed -> wrangler deploy
```

The precompute artifact `dist/forms-index.json` (gitignored, derived, format `index-2`) carries three row sets: `lemmas` (rank, lemma, POS, gloss, stems), `forms` (folded key, tier, lemma rank or `null` for ambiguous keys), and `stems` (folded stem, lemma rank, kind n/v/m). Current counts: 6,210 lemmas, 18,666 form rows (the `key1` merge removed the old duplicate bare-letters rows), 11,333 stems. `dist/forms-seed.sql` is the idempotent reseed (DELETE, then INSERT OR REPLACE in batches of 100); git is the source of truth and D1 is derived (D6).

Deploy gating (D18): `deploy.yml` runs only when the repository variable `DEPLOY_ENABLED` is `true`, so the repository works test-only until the owner completes the one-time Cloudflare setup in `docs/DEPLOY.md`. Free-tier enforcement stays outside application code: edge caching plus one optional free WAF rate-limiting rule.

## P3 implementation (client bundle)

The same engine ships to the browser as committed static assets (D19):

```text
src/strip-types.ts        zero-dependency erasable-TS to JS stripper
src/bundle-gen.ts         generator: 7 ES modules + the dictionary TSV -> public/bundle/
public/bundle/api.js      parse/lemma/version/health + ApiError, imports ./engine/engine.js
public/bundle/engine/*.js fold, data, morph-data, ending, morph, engine (import type lines dropped)
public/bundle/greek-core-dict.tsv  byte-identical copy of data/greek_core_dict.tsv
public/_headers           CORS (Access-Control-Allow-Origin: *); cache left at the platform default (revalidate-always, ETag 304, D22)
```

`tsc`/`esbuild` were rejected (they would add the first build dependency, contradicting the zero-dep policy); the sources are erasable-only by policy, so `strip-types.ts` removes annotations, modifiers, interfaces and type aliases syntactically, with string/comment awareness. The emitted modules are locked byte-for-byte by `tests/bundle.test.ts`: a stale or hand-edited bundle fails CI. The same test holds the bundle to the same parity gate as the Worker: every lemma, folded key and stem must answer identically (entry, tier, score, features) through the bundled engine and the TS engine.

A browser client fetches the modules cross-origin (enabled by `public/_headers`), loads the TSV, and builds the in-memory index once (~75 ms of client-side CPU; the 10 ms Worker rule does not apply, D6). Flagship consumers (satzanalyse) run fully client-side; the JSON API stays for server-to-server callers.
