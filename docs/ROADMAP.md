# Roadmap

Current phase: **P3 in progress: the client bundle is live (commit 843aceb9, CI green 224/224, served at https://greek-api.quoctanvn.workers.dev/bundle/). Next: the first external consumer (satzanalyse rebuild) runs end-to-end on the bundle.**

## Phases

| Phase | Contents | Definition of done | Status |
|---|---|---|---|
| P0 | Repo skeleton, docs (DECISIONS, ARCHITECTURE, API, ACCURACY, COPYRIGHT, ROADMAP), core dict TSV, JSON Schemas, OpenAPI, CI with repo-integrity tests | Owner approves skeleton, repo `qtan-tran/greek-api` created, all files pushed, CI green on GitHub | ✅ Done |
| P1 | Port the 4-tier engine from satzanalyse Part 2 (engine/morph/dict), `index-gen` precompute program, ported test suite (188 tests), golden corpus v0 (John 1:1-5 + Xenophon probe, 46 hand-verified forms), indeclinable form handling (adverbs, particles, prepositions, interjections) with schema-valid features, tier names locked to the API enum (`exact`, `key0`, `key1`, `ending`) | All tests pass in CI; golden corpus gate green; every response validates against the JSON Schemas | ✅ Done |
| P2 | Worker (`src/worker`), D1 database + seed workflow, endpoints `/v1/*`, error model, docs site on Worker assets (D16), `deploy.yml`, smoke tests, quota monitoring (Workers + D1 analytics), optional free WAF rate limiting rule | API live on workers.dev; smoke test green in CI; docs public; D1 read usage logged | ✅ Done |
| P3 | Client bundle (`public/bundle/`: stripper-generated ES modules + TSV, D19) and consumers: satzanalyse rebuild on the bundle, ancient-greek-toolkit API entry, portal widget pilot | One external consumer runs end-to-end on the core | In progress |
| P4 | Gloss layers: Vietnamese glosses from graecum-lexicon (`gloss-lang=vi`), transliteration from TRANSLIT.md, dictionary expansion | `gloss-lang=vi` returns Vietnamese glosses with full attribution | Pending |

## Next steps

1. Log D1 read usage monthly per `docs/DEPLOY.md` (quota issue labeled `quota`).
2. P3: the first consumer (satzanalyse rebuild on the live client bundle).

## History

1. 2026-12-02: P0 skeleton drafted (16 files plus the 6,207-entry dict TSV). Three owner decisions locked via review: repo name `greek-api`, D1 for the forms index, v1 scope parse + lemma + version + health. Not yet pushed.
2. 2026-12-02: Expert review incorporated: `normalized` defined precisely (NFC + lowercase + grave-to-acute), `LemmaMeta` split from `Meta` in OpenAPI, form limit lowered to 256 characters, `generatedIn` documented as wall-clock time, free-tier budget table with D1 quota headroom added to ARCHITECTURE, rate-limit enforcement clarified (edge cache + optional free WAF rule), indeclinable handling and tier-name locking added to the P1 scope.
3. 2026-12-02: P0 pushed (commit fb2b529, 17 files, all verified identical against the commit SHA). CI run 1 red: the stemless allowlist used escape U+1F77 instead of the real character U+1F97; fixed in c7f80b3 by embedding the literal character. CI green. P0 complete.
4. 2026-12-02: P1 ported: 4-tier engine as pure erasable TS (`src/engine`), v1 response builders (`src/api.ts`), precompute program (`src/index-gen.ts`, 6,210 lemmas / 24,607 form keys / 11,333 stems), 188 tests (ported satzanalyse regression suite + API schema gates + golden corpus v0: John 1:1-5 + Xenophon probe). Decisions D12-D15 locked (tier/score contract, honest features, dictionary data fixes, module layout). Four dictionary defects fixed by the golden corpus work (φώς POS, καλῶς, ἡμεῖς/ὑμεῖς, pronoun/relative/numeral obliques).
5. 2026-12-02: P1 pushed (commit 9fd82b2, 20 files, all verified identical). CI green on the first run, including the index-gen precompute check. P1 complete; P2 (Worker + D1 + deploy) starts next.
6. 2026-12-02: P2 drafted: pure ending.ts/morph.ts split (shared resolution code), D1-backed Worker core (two batched queries per parse), migrations + idempotent seed pipeline (index-2: 18,666 form rows, ambiguous keys stored as NULL), docs site on Worker assets, gated deploy.yml, 216 tests including a full-dictionary D1 parity sweep. Decisions D16-D18 locked.
7. 2026-12-02: P2 pushed (commit 411d1a7, 23 files, all verified identical). CI green on the first run: 216/216 tests, including the full-dictionary D1 parity sweep (every lemma, form key and stem answers identically through the D1-backed worker core and the in-memory engine). P2 code complete; the API goes live when the owner finishes the one-time Cloudflare setup in docs/DEPLOY.md.
8. 2026-12-10: P2 go-live. The owner completed the one-time Cloudflare setup (D1 database greek-api-forms, API token with explicit D1/Workers permissions, DEPLOY_ENABLED variable); first deploy run went red at the schema step (template token missing the D1 Edit permission, fixed with an explicit-permission custom token), then green on the retry. API live at https://greek-api.quoctanvn.workers.dev (health ok, verified: parse παιδεύεις returns παιδεύω, tier ending). Base URL updated in docs/API.md, openapi.json (root and public copy), README and the docs page.
9. 2026-12-10: P3 bundle drafted: zero-dependency type stripper (`src/strip-types.ts`), generator (`src/bundle-gen.ts`) emitting 7 committed ES modules plus the dictionary TSV into `public/bundle/`, `public/_headers` CORS for cross-origin imports, 8 new tests (byte-lock regeneration, full-dictionary bundle parity sweep, api/schema/error parity) for 224 total. Decision D19 locked. Pushed the same day (commit 843aceb9, 18 files: 12 new + 6 modified), verified 18/18 identical, CI green on the first run (224/224); the bundle is live at https://greek-api.quoctanvn.workers.dev/bundle/.
