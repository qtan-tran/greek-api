# Decisions

Locked decisions for greek-api. Each entry records the decision, its rationale, and its status. Decisions are only reopened through a new numbered entry.

## D1. Repo name: `greek-api`

Owner decision, 2026-12-02. Short and brandable. Considered `ancient-greek-api` for naming consistency with `ancient-greek-toolkit`; ecosystem consistency is carried by the README description and documentation instead of the repo name.

Status: locked.

## D2. Core-first architecture

The morphology engine lives in this repo as an independent library. satzanalyse (and any future tool) is a pure consumer that pins a core version and runs its own tests. Rationale: one implementation, one accuracy program, consistent results across every tool in the ecosystem. satzanalyse in its current form is the porting baseline, not the final product.

Status: locked.

## D3. Two delivery paths

1. **Client bundle**: the engine as an ES module plus precomputed index shards, served as static assets (unmetered on Cloudflare; also self-hostable under MIT). Flagship consumers (satzanalyse, portal widgets) use this path and consume zero Worker requests.
2. **JSON API**: a Worker for server-side consumers, designed to stay inside the free tier.

Rationale: this split is what keeps the project inside the Cloudflare free tier permanently, no matter how popular the client tools become.

Status: locked.

## D4. Forms index storage: Cloudflare D1

Owner decision, 2026-12-02. The precomputed forms index lives in D1 with indexed lookups, keeping per-request CPU under the free-plan limit. Static index shards remain a documented fallback (switching the router is a one-file change). KV is not used in v1: its 1,000 writes/day free quota fits the seed pipeline poorly and range queries are awkward.

Status: locked.

## D5. API v1 scope

Owner decision, 2026-12-02. v1 exposes exactly:

- `GET /v1/parse`
- `GET /v1/lemma/{headword}`
- `GET /v1/version`
- `GET /v1/health`

No batch endpoint in v1. If demand appears, batch parsing is added later as an additive endpoint, following the stability contract.

Status: locked.

## D6. Free tier only, forever

No paid Cloudflare plan, no costs for API callers. Three design rules enforce this:

1. Heavy consumption routes through the unmetered static bundle; the API serves server-side convenience.
2. The engine never builds an index inside a request (the measured browser baseline needs ~75 ms; the free plan allows 10 ms CPU per request). Indexes are precomputed in CI.
3. Git is the source of truth; D1 is derived data that can be reseeded from `data/` by one workflow at any time.

Status: locked.

## D7. Interface language: English

Docs, API, repo content, and error messages are in English. English glosses are the v1 default. The Vietnamese gloss layer (from graecum-lexicon) is a Phase 4 additive, selected with `gloss-lang=vi`.

Status: locked.

## D8. Stability contract

`/v1` is frozen: changes are additive only (new optional response fields), never renaming or removing fields. JSON Schemas for every response are published under `schemas/`, the OpenAPI document under `openapi.json`. The engine follows semantic versioning; every response carries `meta.engine` and `meta.data`. Removing a field requires a 6-month deprecation notice (changelog plus `Deprecation` header) and lands in `/v2`, never in `/v1`.

Status: locked.

## D9. Honesty principle

Ambiguous or undetermined forms return an empty `candidates` array with `meta.ambiguous: true` and a human-readable note. The engine never invents an analysis. Known limitations are published in `docs/ACCURACY.md` rather than hidden.

Status: locked.

## D10. Licenses

MIT for code. CC BY-SA 4.0 for data: the core dictionary TSV, gloss layers, and precomputed index artifacts derived from them. Attribution text for data reuse is defined in `docs/COPYRIGHT.md`.

Status: locked.

## D11. Stack

TypeScript (erasable-only syntax, native type stripping), Node >= 22.18 for tests and build tooling, zero runtime dependencies in the Worker. CI runs on GitHub Actions (free for public repositories); deployment via wrangler-action starts at Phase 2.

Status: locked.

## D12. Tier reporting and the score contract

Owner review, 2026-12-02 (P1 port). The four lookup indexes map to the API tier enum as follows: `keyA` hit = `exact`, `key0` hit = `key0`, `key1` hit = `key1`, and the bare-letters index (`bk`) is reported as `key1` (same accent- and breathing-insensitive family, one step stricter). The ending-stripped reconstruction is `ending`. Candidate scores are deterministic: `exact` = 100, `key0` = 80, `key1` = 60, `ending` = the reconstruction coverage (characters of the token explained: stem + ending + double credit for augment/reduplication). Consumers must treat scores as ranking hints within a response, never as confidence percentages.

Status: locked.

## D13. Morphology features are honest, not complete

P1 port decision, 2026-12-02. Ending-table features carry only what the ending itself guarantees. Two-way ambiguous endings omit the conflicting feature instead of guessing: 1st-declension `-ης` reports only `number: singular` (genitive feminine or nominative masculine), `-ας` reports no features (accusative plural feminine or nominative singular masculine). The morphology hint scan collects all table matches and the longest matched ending wins (the satzanalyse draft capped the scan at two matches, which let a short ending shadow a long one, e.g. λέγοντας reading as an aorist instead of the participle). Exact morphology keys are resolved accent-preserving first (keyA), then accent-folded (key0), so accent-only homonyms (article ὁ vs relative ὅ) keep distinct readings.

Status: locked.

## D14. Dictionary data fixes land with the engine port

P1 port decision, 2026-12-02. Four data defects found by the golden corpus work are fixed in the TSV (count 6,207 to 6,210, appended at the end so existing frequency ranks do not shift):

1. `φώς` POS corrected from `ADV` to `N-3m` (poetic "man"); the Attic `φῶς` (light) is claimed editorially to `φάος`.
2. `καλῶς` (adverb "well") added; it was shadowed by the unrelated noun `κάλως` (reefing rope) at the accent-folded tier.
3. `ἡμεῖς` / `ὑμεῖς` added (PRON-PERS); their obliques are editorial keys, so `ἡμᾶς` no longer resolves to `ἐμός`.
4. Relative, numeral and indefinite-pronoun obliques (ὅ, ὅν, ἕν, τινά, τίνα and family) are editorial keys pointing at their dictionary lemmas, so they no longer collide with the article, the preposition ἐν, or ending-tier reconstructions like τίνω.

Status: locked.

## D15. Engine module layout

P1 port decision, 2026-12-02. `src/engine/` is a pure library (no I/O, no globals): `fold.ts` (Unicode keys), `data.ts` (editorial forms, preverbs, POS classes), `morph-data.ts` (exact morphology + ending tables with structured features), `engine.ts` (index build, tiered lookup, morphology hints), `types.ts` (shared types). `src/api.ts` builds schema-valid v1 responses; `src/index-gen.ts` is the CI precompute program that emits `dist/forms-index.json` (gitignored, derived) for the Phase 2 D1 seed. Tests import the engine directly; no build step exists at P1.

## D16. The docs site is served by the Worker, not a separate Pages project

P2 decision, 2026-12-02. The landing page (`public/index.html`, with a small inline parse demo) and a byte-identical copy of `openapi.json` are served from the Worker's static assets binding (unmetered). A separate Cloudflare Pages project was rejected: one project means one deploy, one quota surface, one rollback story, and the same `wrangler deploy` in CI publishes API and docs together. The `public/openapi.json` copy is locked to the root spec by a test. The client-side engine bundle (P3) will live in the same assets directory.

Status: locked.

## D17. D1 stores ambiguous keys as NULL rows, and the key1 tier is pre-merged

P2 decision, 2026-12-02. The `forms` table keeps one row per (folded key, tier): ambiguous keys are stored with `lemma_id` NULL instead of being skipped, so the worker can distinguish "ambiguous at this tier, fall through" from "no row", exactly like the in-memory index markers. The `key1` tier merges the accent-folded (idx1) and bare-letters (idx2) indexes per key with engine lookup precedence (concrete idx1 wins; an ambiguous idx1 key falls through to the bare-letters row; only a key ambiguous in both stays NULL). Bare-letters keys shorter than two characters never enter the seed: the engine's length gate would discard them anyway. This drops the artifact format to `index-2` (18,666 form rows instead of 24,607 duplicated keys). Parity is not assumed: `tests/worker.test.ts` sweeps every lemma, folded key and stem and requires identical entry, tier, score and features between the D1-backed core and the Engine.

Status: locked.

## D18. Deploys are opt-in via the DEPLOY_ENABLED repository variable

P2 decision, 2026-12-02. `deploy.yml` gates the whole job on `vars.DEPLOY_ENABLED == 'true'`. Until the owner creates the D1 database, fills in `database_id`, and sets the Cloudflare secrets (one-time runbook in `docs/DEPLOY.md`), a push to `main` runs tests and the index precompute only and publishes nothing. The deploy itself is always the same pipeline: full test suite, index-gen, apply `migrations/0001_init.sql`, reseed `dist/forms-seed.sql` (idempotent: DELETE then INSERT OR REPLACE), `wrangler deploy`. Rate limiting stays outside application code: edge caching plus one optional free WAF rule (D6); no in-memory counters, Workers are stateless.

Status: locked.

## D19. The client bundle is generated by a zero-dependency type stripper and committed as locked artifacts

P3 decision, 2026-12-10. The browser bundle under `public/bundle/` is generated by `src/bundle-gen.ts` from the same erasable-TS sources the Worker and the tests use, via the hand-written stripper in `src/strip-types.ts`. tsc/esbuild were rejected: they would add the first build dependency (contradicting the zero-dependency policy), and the sources are erasable-only by policy, so type annotations can be removed syntactically. The emitted ES modules (`api.js`, `engine/*.js`) and a byte-identical copy of the dictionary TSV are committed, exactly like `public/openapi.json`: deploys need no build step (`wrangler deploy` uploads `public/` as-is), and `tests/bundle.test.ts` locks every artifact byte-for-byte, so a stale or hand-edited bundle fails CI. The browser client builds its in-memory index once on load (~75 ms), which is client-side CPU and does not touch the 10 ms Worker rule (D6); this is what lets flagship consumers run unmetered on static assets. Cross-origin imports are enabled by `public/_headers` (CORS plus a one-day cache on `/bundle/*`). Parity is not assumed: the same test sweeps every lemma, folded key and stem and requires identical entry, tier, score and features between the bundled engine and the TS engine.

Status: locked.

## D20. Deploys reseed D1 only when the dictionary actually changed

Ops decision, 2026-12-11. Trigger: three deploys in one day (2026-12-10: go-live, the P3 bundle push, the ROADMAP flip) each ran the full reseed, and the combined DELETE + INSERT + index writes exceeded the D1 free tier limit of 100,000 rows written per day; Cloudflare blocked writes until the daily reset. Reads were never affected and the data stayed intact, but the incident showed the reseed was the only write consumer and ran regardless of need. Fix: `migrations/0002_meta.sql` adds a `meta` table; the deploy computes the sha256 of the generated `dist/forms-seed.sql`, compares it with the last applied hash stored in D1, and reseeds only when it differs, recording the new hash after a successful seed. Code-only deploys now write ~2 rows; only a real dictionary change pays the ~72,000-85,000 rows of a full reseed, so at most one dictionary-change deploy per day stays inside the free tier. The hash doubles as a self-healing guard: an interrupted reseed never records its hash, so the next deploy starts the reseed from scratch (the seed is DELETE-then-INSERT, idempotent). A git-diff check was considered instead and rejected: the database, not the workflow log, is where the applied-seed truth lives.

Status: locked.

## D21. MorphHint carries the matched ending; bundle consumers may drive the Engine class directly

P3 follow-up decision, 2026-12-11. Trigger: the first bundle consumer (satzanalyse) renders an endings table in its worksheet and needs the matched ending string, but MorphHint exposed only cat/note/f/conf. `morphHint()` now also returns `end` = the matched ending in its folded form (final ς stored as σ, exactly as the ending tables hold it; no leading dash) for ending-scan hints, and the empty string for exact-table, invariable and iota-subscript hints. The `/v1` responses are untouched (they expose `features` only), so no schema or OpenAPI change is involved. Consumers normally call `api.parse(engine, form)`; flagship consumers may additionally call `Engine.lookup`/`Engine.morph` directly for the richer engine fields (tier, score, conf, note, end, stems). That class surface is versioned with `engine` and is deliberately not part of the frozen `/v1` contract.

Status: locked.

## D22. Bundle responses revalidate on every load; no long-lived cache on stable filenames

Ops decision, 2026-12-11. Trigger: the first bundle consumer (satzanalyse) went live right after the D21 bundle update and its browser received the pre-D21 `morph.js` (no `end` field), leaving the consumer's endings table empty: `public/_headers` had set `Cache-Control: public, max-age=86400` on stable, mutable filenames, so a browser or a Cloudflare edge POP can serve a bundle module for a full day after a deploy, and because the module graph is fetched per file, even a mix of old and new modules is possible. The old comment claiming the content was version-addressed was wrong: `/bundle/engine/morph.js` keeps its name across releases. Fix: the `Cache-Control` override is removed entirely, so static assets keep the platform default (`public, max-age=0, must-revalidate` plus a content-hash `ETag`): every load revalidates each module with a cheap conditional request (304, body not re-downloaded) and picks up the current deploy immediately. Serving stays unmetered (static assets). Version-pinned URLs were considered and rejected for now: relative imports inside the module graph do not carry a query string, so per-file pinning would need a manifest discovery step or versioned internal imports, complexity not justified with few consumers; revisit if revalidation ever shows up in latency. Supersedes the caching half of D19. A one-time hard refresh (or edge purge) drops copies cached under the old header.

Status: locked.
