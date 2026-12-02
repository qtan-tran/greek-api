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
