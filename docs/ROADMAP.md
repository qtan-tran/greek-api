# Roadmap

Current phase: **P0 (skeleton drafted, awaiting owner review before push).**

## Phases

| Phase | Contents | Definition of done | Status |
|---|---|---|---|
| P0 | Repo skeleton, docs (DECISIONS, ARCHITECTURE, API, ACCURACY, COPYRIGHT, ROADMAP), core dict TSV, JSON Schemas, OpenAPI, CI with repo-integrity tests | Owner approves skeleton, repo `qtan-tran/greek-api` created, all files pushed, CI green on GitHub | In progress (draft) |
| P1 | Port the 4-tier engine from satzanalyse Part 2 (engine/morph/dict), `index-gen` precompute program, ported test suite (186+ tests), golden corpus v0 (John 1:1-5 + Xenophon probe), indeclinable form handling (adverbs, particles, prepositions, interjections) with schema-valid features, tier names locked to the API enum (`exact`, `key0`, `key1`, `ending`) | All tests pass in CI; golden corpus gate green; every response validates against the JSON Schemas | Pending |
| P2 | Worker (`src/worker`), D1 database + seed workflow, endpoints `/v1/*`, error model, docs site on Pages, `deploy.yml`, smoke tests, quota monitoring (Workers + D1 analytics), optional free WAF rate limiting rule | API live on workers.dev; smoke test green in CI; docs public; D1 read usage logged | Pending |
| P3 | Consumers: satzanalyse rebuild on the client bundle, ancient-greek-toolkit API entry, portal widget pilot | One external consumer runs end-to-end on the core | Pending |
| P4 | Gloss layers: Vietnamese glosses from graecum-lexicon (`gloss-lang=vi`), transliteration from TRANSLIT.md, dictionary expansion | `gloss-lang=vi` returns Vietnamese glosses with full attribution | Pending |

## Next steps

1. Owner reviews the P0 skeleton (canvas).
2. Owner creates the empty repo `qtan-tran/greek-api` (the GitHub connector cannot create repos; precedent: graecum-lexicon).
3. Push all P0 files in one commit, verify file contents against the commit SHA, confirm CI green.
4. Start P1: pull `assets__engine.js`, `assets__morph.js`, `assets__dict.js` from the satzanalyse topic as porting source material.

## History

1. 2026-12-02: P0 skeleton drafted (16 files plus the 6,207-entry dict TSV). Three owner decisions locked via review: repo name `greek-api`, D1 for the forms index, v1 scope parse + lemma + version + health. Not yet pushed.
2. 2026-12-02: Expert review incorporated: `normalized` defined precisely (NFC + lowercase + grave-to-acute), `LemmaMeta` split from `Meta` in OpenAPI, form limit lowered to 256 characters, `generatedIn` documented as wall-clock time, free-tier budget table with D1 quota headroom added to ARCHITECTURE, rate-limit enforcement clarified (edge cache + optional free WAF rule), indeclinable handling and tier-name locking added to the P1 scope.
