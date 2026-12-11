# API reference (v1)

Base URL: `https://greek-api.quoctanvn.workers.dev` (live since 2026-12-10, Cloudflare Workers free tier). All endpoints are public: no authentication, no API key, no cost.

## Endpoints

### GET /v1/parse

Analyze one inflected Greek form and return ranked morphological candidates.

| Query parameter | Required | Default | Notes |
|---|---|---|---|
| `form` | yes | | One Greek word form, polytonic or monotonic, NFC or NFD. Maximum 256 characters. |
| `max` | no | 5 | Maximum number of candidates returned (1-20) |
| `gloss-lang` | no | `en` | `en` in v1; `vi` arrives with Phase 4 |

```text
GET https://greek-api.quoctanvn.workers.dev/v1/parse?form=παιδεύεις&max=5
```

```json
{
  "form": "παιδεύεις",
  "normalized": "παιδεύεις",
  "candidates": [
    {
      "lemma": "παιδεύω",
      "pos": "V-1",
      "features": {
        "person": "2",
        "number": "singular",
        "tense": "present",
        "voice": "active",
        "mood": "indicative"
      },
      "gloss": {"en": "to educate, teach"},
      "tier": "exact",
      "score": 12
    }
  ],
  "meta": {
    "engine": "0.1.0",
    "data": "dict-1.0.0",
    "ambiguous": false,
    "generatedIn": 0.6
  }
}
```

`normalized` is the input after NFC normalization, lowercasing, and grave-to-acute accent conversion; diacritics are kept. A form pasted in NFD therefore shows its NFC form here. `meta.generatedIn` is approximate wall-clock processing time in milliseconds (`performance.now()` in the worker), not a pure CPU-time measure. If the form cannot be determined, `candidates` is `[]` and `meta.ambiguous` is `true` with a `meta.note` explaining the tier outcome. The API never invents an analysis.

### Tiers and scores

`tier` records how the lemma was found:

| Tier | Meaning |
|---|---|
| `exact` | Accent-preserving folded key: a dictionary headword or editorial form (grave folds to acute) |
| `key0` | Pitch/quantity accents folded, breathings and iota subscript kept |
| `key1` | Breathings, iota subscript and diaeresis folded too |
| `ending` | Ending-stripped reconstruction (augment, preverb or reduplication rebuilt) |

Scores are tier-relative ranking hints, not confidence values. The key tiers use a fixed scale: `exact` = 100, `key0` = 80, `key1` = 60. The `ending` tier instead reports the reconstruction coverage: how many characters of the form the reconstruction explains (stem + ending + double credit for augment/reduplication). Do not compare scores across tiers as one absolute scale; rank candidates within a response, not between tiers.

### GET /v1/lemma/{headword}

Return dictionary data for one lemma: stems, POS code, English gloss, frequency rank.

```text
GET https://greek-api.quoctanvn.workers.dev/v1/lemma/παιδεύω
```

```json
{
  "lemma": "παιδεύω",
  "stems": ["παιδευ"],
  "pos": "V-1",
  "gloss": {"en": "to educate, teach"},
  "rank": 412,
  "meta": {"engine": "0.1.0", "data": "dict-1.0.0"}
}
```

### GET /v1/version

Report the engine version, data version, and index format version. Useful for consumers that cache responses.

### GET /v1/health

Return `200 {"status": "ok"}` with versions when the worker and D1 are healthy; intended for monitoring.

## Error model

Errors use JSON problem details:

| Status | Condition |
|---|---|
| 400 | Missing or invalid `form` (empty, over 256 characters, no Greek content) |
| 404 | Unknown lemma in `/v1/lemma/{headword}`, unknown path, or unsupported method under `/v1` |
| 429 | Soft rate limit exceeded (see below) |
| 500 | Unexpected internal error |

```json
{
  "type": "https://greek-api/errors/bad-request",
  "title": "Invalid form parameter",
  "status": 400,
  "detail": "The form parameter must contain Greek characters."
}
```

## Caching and rate limits

- `GET` responses carry `cache-control: public, max-age=86400`. A given form never changes meaning, so client and edge caching are safe and encouraged.
- CORS: `access-control-allow-origin: *`.
- Soft limits: about 10 requests/second/IP and 100,000 requests/day across the API. Workers are stateless across many isolates, so these limits are enforced opportunistically, not by in-memory counters alone: edge caching keeps repeat forms off the worker entirely, and a free Cloudflare rate limiting rule (WAF) can be enabled at Phase 2 if abuse appears. Exceeding limits returns `429` with a `retry-after` header and a pointer to the client bundle as the zero-cost alternative.
- D1 headroom: each parse performs at most two batched indexed D1 queries (a few rows each). Even at the full 100,000 requests/day worker cap, that is at most ~300,000 row reads/day, far below the D1 free tier (5 million row reads/day). Quotas are checked at Phase 2 in the Cloudflare analytics dashboard.
- Heavy users are expected to self-serve: the engine is also published as a client-side bundle (MIT) that runs entirely in their own page or server, consuming zero API quota.

## Client bundle

Server-to-server callers use `/v1/*`. Browser tools can instead run the same engine locally: the committed bundle under `/bundle/` on this deployment serves the engine as plain ES modules plus the dictionary TSV, with CORS enabled (`public/_headers`). Bundle responses are never cached beyond a load: they keep the static-assets platform default (`public, max-age=0, must-revalidate` with a content-hash `ETag`), so a consumer revalidates with a cheap 304 and always runs the deployed version (D22).

```js
const { Engine } = await import('https://greek-api.quoctanvn.workers.dev/bundle/engine/engine.js');
const api = await import('https://greek-api.quoctanvn.workers.dev/bundle/api.js');

const tsv = await (await fetch('https://greek-api.quoctanvn.workers.dev/bundle/greek-core-dict.tsv')).text();
const engine = new Engine(tsv);            // builds the in-memory index once (~75 ms)

const result = api.parse(engine, 'παιδεύεις');  // same candidates as GET /v1/parse
```

The bundle is generated from the same sources as the Worker (`src/bundle-gen.ts`), locked byte-for-byte by `tests/bundle.test.ts`, and held to the same full-dictionary parity gate, so `api.parse(engine, form)` returns exactly the fields documented above for `/v1/parse` (minus HTTP status codes; `ApiError` is thrown instead). `api.lemma`, `api.version` and `api.health` mirror their endpoints the same way. The bundle URL pattern is `<base>/bundle/...` on any deployment of this project.

The bundle also exposes the `Engine` class itself, so flagship consumers may drive `engine.lookup(form)` and `engine.morph(form, entry)` directly for the richer engine fields (tier, score, conf, note, and the matched ending `end` per D21 in `docs/DECISIONS.md`). This class surface is versioned with the engine version and is not part of the frozen `/v1` contract.

## Stability contract

- `/v1` is frozen: only additive changes (new optional fields) are made.
- Every response schema is published under `schemas/` and in `openapi.json`.
- Every response carries `meta.engine` and `meta.data`; consumers can pin or cache per version.
- Breaking changes, if ever needed, land in `/v2` after a 6-month deprecation notice (changelog entry plus `Deprecation` response header). `/v1` keeps working unchanged.

## Gloss languages

v1 returns English glosses. Vietnamese glosses (`gloss-lang=vi`) are an additive Phase 4 layer sourced from the graecum-lexicon project under CC BY-SA 4.0.
