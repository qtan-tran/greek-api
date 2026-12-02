# Architecture

## Stack

- TypeScript with erasable-only syntax (native type stripping), Node >= 22.18 for tests and build tooling.
- Zero runtime dependencies. The Worker, the test suite, and the build programs use only the standard library.
- Cloudflare free tier: Workers + D1 + static assets. Deployment via wrangler-action in GitHub Actions, starting at Phase 2.

## Layers

| Layer | Path | Runs where | Responsibility |
|---|---|---|---|
| Engine | `src/engine` | Node (tests, index-gen) and Worker | Pure functions, no I/O: NFC normalization, folding, 4-tier lookup, ranking |
| Index generator | `src/index-gen` | Node, inside CI | Reads `data/greek_core_dict.tsv`, produces the precomputed forms index and the D1 seed |
| Worker | `src/worker` | Cloudflare Workers | Request routing, indexed D1 queries, cache headers, problem-details errors |
| Client bundle | `public/` | Browser (static assets) | ES module build of the engine plus index shards for client-side consumers |

## Lookup tiers (ported baseline)

The engine resolves a surface form through ordered tiers, stopping at the first tier that yields candidates:

1. **exact**: accent-exact match (grave normalized to acute).
2. **key0**: pitch accents stripped, breathings and iota subscript kept.
3. **key1**: breathings and iota subscript also stripped.
4. **key2 + ending strip**: bare key compared against stem tables (gate: minimum 2 characters).

Ranking within a tier follows the coverage score `stem.length + ending.length + 2 * prefix`, with a frequency-rank gap of at least 300 as a tie-break. Forms that remain ambiguous resolve to empty candidates plus an `ambiguous` flag (D9).

## The 10 ms rule

The Cloudflare free plan allows 10 ms of CPU per Worker request. The baseline browser engine needs roughly 75 ms to build its in-memory index, so the worker never builds indexes at request time. Instead, CI runs `index-gen` to precompute a folded forms table, and a request performs only NFC normalization plus one to three indexed D1 queries (well under 1 ms of CPU).

## Free-tier budget

| Resource | Free tier | greek-api worst case |
|---|---|---|
| Worker requests | 100,000/day | Bound by design: flagship consumers use the bundle |
| Worker CPU | 10 ms/request | < 1 ms (NFC + indexed D1 reads) |
| D1 row reads | 5,000,000/day | 1-3 per parse, so at most ~300,000/day at the full request cap (~6%) |
| D1 row writes | 100,000/day | Seed pipeline only, runs in Actions |
| Static assets | Unmetered | Bundle + index shards live here |

Quota usage is checked in the Cloudflare analytics dashboard at Phase 2 and monitored through the ecosystem status worker. The D1 read quota is never the binding constraint: the worker request cap is reached first.

## Data flow

```mermaid
flowchart LR
  tsv["data/greek_core_dict.tsv (git)"] --> gen["index-gen (Node, CI)"]
  gen --> d1["D1: lemmas + forms tables"]
  gen --> shards["public/ index shards (static assets)"]
  req["GET /v1/parse"] --> nfc["NFC normalize + fold"]
  nfc --> q["indexed D1 query"]
  q --> rank["rank + JSON response"]
```

## D1 schema

```sql
CREATE TABLE lemmas (
  lemma_id INTEGER PRIMARY KEY,
  lemma    TEXT NOT NULL UNIQUE,
  stems    TEXT NOT NULL,          -- '|'-joined stem list
  pos      TEXT NOT NULL,          -- Perseus-style POS code (N-1m, V-1, ...)
  gloss_en TEXT NOT NULL,
  rank     INTEGER NOT NULL        -- frequency rank for tie-breaking
);

CREATE TABLE forms (
  folded_form TEXT NOT NULL,       -- key2-folded surface form
  lemma_id    INTEGER NOT NULL REFERENCES lemmas(lemma_id),
  features    TEXT NOT NULL,       -- JSON: case/number/gender/person/tense/voice/mood
  tier        TEXT NOT NULL,       -- exact | key0 | key1 | ending
  score       INTEGER NOT NULL
);

CREATE INDEX idx_forms_form ON forms(folded_form);

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL               -- data version, engine version, index format version
);
```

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
src/engine/engine.ts     Engine class: index build, tiered lookup, morphology hints
src/engine/types.ts      shared types (Features, Tier, DictEntry, ...)
src/api.ts               v1 response builders: parse, lemma, version, health
src/index-gen.ts         CI precompute: data/*.tsv -> dist/forms-index.json
```

The precompute artifact `dist/forms-index.json` (gitignored, derived) carries three row sets for the Phase 2 D1 seed: `lemmas` (id, lemma, POS, gloss, rank), `forms` (folded key, tier, lemma id; ambiguous keys are skipped so the worker returns `ambiguous: true` for them), and `stems` (folded stem, lemma id, kind n/v/m for the ending tier). Current counts: 6,210 lemmas, 24,607 form keys, 11,333 stems.

Tier reporting per `docs/DECISIONS.md` D12: keyA = `exact`, key0 = `key0`, key1 = `key1`, the bare-letters index also reports `key1`, the ending reconstruction reports `ending`. Scores: 100/80/60 for the key tiers, reconstruction coverage for `ending`.
