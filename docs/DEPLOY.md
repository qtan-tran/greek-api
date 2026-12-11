# Deploy runbook (Phase 2)

The API runs on the Cloudflare free tier only: no paid features, ever
(docs/DECISIONS.md D6). This page is the one-time setup and the routine
for every change. Everything code-side is already in the repository:
the deploy workflow (`.github/workflows/deploy.yml`) runs the full test
suite, rebuilds the index in CI, reseeds D1 from git, and deploys the
Worker.

## Free-tier design rules (already implemented)

1. Indexes are precomputed in CI (`src/index-gen.ts`), never inside a
   request; a parse costs at most two batched D1 queries.
2. Git is the source of truth; D1 is derived and reseeded from
   `dist/forms-seed.sql` on every deploy (idempotent: DELETE, then
   INSERT OR REPLACE).
3. `GET` responses are edge-cacheable for a day; the docs page and
   `openapi.json` are served from static assets (unmetered).

## One-time setup (about 10 minutes)

1. **Create the D1 database** (free tier):

   ```text
   npx wrangler d1 create greek-api-forms
   ```

   Copy the printed `database_id` into `wrangler.jsonc` (replace
   `TODO_FILL_AT_PHASE_2`) and commit the change.

2. **Create an API token** at
   `https://dash.cloudflare.com/profile/api-tokens` with the
   **Edit Cloudflare Workers** template (it covers Workers scripts and
   D1). Then add two repository secrets
   (`Settings > Secrets and variables > Actions`):

   | Secret | Value |
   |---|---|
   | `CLOUDFLARE_API_TOKEN` | the token created above |
   | `CLOUDFLARE_ACCOUNT_ID` | the account id shown on the D1 page |

3. **Enable deploys**: in the same settings page create a repository
   *variable* (not a secret) `DEPLOY_ENABLED` with the value `true`.
   Until it exists, `deploy.yml` skips itself, so the repository stays
   test-only and nothing is published by accident.

4. **Deploy**: push to `main` (or run the deploy workflow manually).
   The workflow applies `migrations/0001_init.sql`, seeds
   `dist/forms-seed.sql`, and deploys the Worker. The API is then live
   at `https://greek-api.<account>.workers.dev`.

5. **Verify**:

   ```text
   curl https://greek-api.<account>.workers.dev/v1/health
   curl "https://greek-api.<account>.workers.dev/v1/parse?form=παιδεύεις"
   ```

   Then update the base URL in `docs/API.md` and the servers list in
   `openapi.json` (and its `public/` copy) with the real URL.

## Routine for every change

Nothing manual: a push to `main` re-runs tests, rebuilds the index,
reseeds D1, and redeploys. Dictionary changes never need surgery on the
database; the seed is regenerated from `data/greek_core_dict.tsv`.

## Quota monitoring (free tier)

| Resource | Free limit | Expected use |
|---|---|---|
| Worker requests | 100,000/day | Soft-capped by design (see below) |
| Worker CPU | 10 ms/request | Far below; no index build ever runs in-request |
| D1 rows read | 5 million/day | <= 2 queries x a few rows per parse: worst case ~300,000/day |
| D1 rows written | 100,000/day | Deploy reseed only, and only when the dictionary changed (D20); code-only deploys write ~2 rows |

Check monthly in the Cloudflare dashboard: `Workers & Pages > greek-api
> Metrics` for requests/CPU, and `Storage & Databases > D1 >
greek-api-forms > Metrics` for rows read. Log the numbers once per
month in an issue labeled `quota` so drift is visible.

### D1 write budget (incident 2026-12-10, D20)

A full reseed writes all ~36,000 rows twice over (DELETE plus INSERT,
plus index writes), roughly 72,000-85,000 rows. Three deploys in one
day therefore exceeded the 100,000 rows/day free limit and Cloudflare
blocked D1 writes until the daily reset. Reads were never affected
(reads have their own quota) and the stored data stayed intact.

The fix (D20): the deploy records the sha256 of the seed it applied in
the D1 `meta` table (`migrations/0002_meta.sql`). A deploy whose
generated seed is byte-identical skips the reseed and writes ~2 rows;
only a real dictionary change pays the full reseed. Consequences:

- Code-only pushes (docs, worker code, tests) are effectively free.
- A dictionary change costs one full reseed: keep at most one
  dictionary-change deploy per day on the free tier.
- If a reseed is interrupted (quota, failure), the hash is not updated,
  so the next deploy reseeds again from scratch: self-healing, no
  partial state survives.


## Rate limiting (optional, free)

The API is stateless, so limits are enforced opportunistically:
`cache-control: public, max-age=86400` keeps repeat forms at the edge,
and heavy users are pointed to the client bundle (P3) which consumes
zero quota. If abuse appears, add one free rule in
`Security > WAF > Rate limiting rules` (the free plan allows one):
match `http.request.uri.path contains "/v1/"`, period 10 seconds,
requests 100, action Block for 10 seconds. That is the entire
mechanism; no application code changes.

## Rollback

`wrangler rollback` reverts to the previous Worker version instantly;
D1 keeps the last good seed until the next deploy rewrites it. For a
data problem, fix the TSV in git and redeploy: the reseed is
idempotent and self-healing.
