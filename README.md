# greek-api

Ancient Greek morphology core: a shared, reliable morphological analysis engine for Ancient Greek, delivered as a public JSON API and a client-side JavaScript bundle.

**Status: Phase 2 (API and deploy pipeline).** The 4-tier lookup engine, the v1 response builders, the Cloudflare Worker over D1, the idempotent seed pipeline and the test suite (216 tests: ported satzanalyse regression tests, API schema gates, golden corpus v0, D1 parity sweep) are in place. The API goes live once the one-time Cloudflare setup in `docs/DEPLOY.md` is done (it is opt-in via the `DEPLOY_ENABLED` repository variable).

## Why this project exists

- **One core, many tools.** satzanalyse, ancient-greek-toolkit, graecum-vn portal widgets, and third-party tools all parse Greek forms through the same engine and the same data, so analysis results are consistent across the whole ecosystem.
- **Honest analysis.** The engine returns ranked candidates and reports ambiguity. It never invents an analysis: if a form cannot be determined, candidates come back empty with an `ambiguous` flag.
- **Free by design.** Flagship consumers run client-side from static assets (unmetered). The JSON API stays inside the Cloudflare Workers free tier. No account, no key, no cost for API callers, ever.

## The API (Phase 2)

```text
GET /v1/parse?form=παιδεύεις&max=5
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
        "person": "2", "number": "singular", "tense": "present",
        "voice": "active", "mood": "indicative"
      },
      "gloss": {"en": "to bring up"},
      "tier": "ending",
      "score": 9
    }
  ],
  "meta": {"engine": "0.1.0", "data": "dict-1.0.0", "ambiguous": false}
}
```

Full reference: `docs/API.md` and `openapi.json`.

## Using the engine locally

The core is a pure TypeScript library with zero dependencies. It runs anywhere Node 22+ (or a Worker) runs:

```ts
import { readFileSync } from 'node:fs';
import { Engine } from './src/engine/engine.ts';
import { parse } from './src/api.ts';

const engine = new Engine(readFileSync('data/greek_core_dict.tsv', 'utf8'));
const result = parse(engine, 'παιδεύεις');
```

The precompute program builds the deterministic forms index and the D1 seed (never inside a request, see `docs/DECISIONS.md` D6):

```text
node src/index-gen.ts   # writes dist/forms-index.json + dist/forms-seed.sql (gitignored)
```

Deploying is a one-time Cloudflare setup plus `git push`: `docs/DEPLOY.md`.

## Documentation

| File | Contents |
|---|---|
| `docs/DECISIONS.md` | Locked decisions and their rationale |
| `docs/ARCHITECTURE.md` | Layers, lookup tiers, D1 schema, free-tier design rules |
| `docs/API.md` | HTTP reference, stability contract, error model |
| `docs/ACCURACY.md` | Quality gates, golden corpus, known limits, issue process |
| `docs/ROADMAP.md` | Phases P0-P4, status, history |
| `docs/COPYRIGHT.md` | Data sources, licenses, attribution |

## Data

`data/greek_core_dict.tsv` holds 6,210 entries (lemma, stems, POS code, English gloss) compiled from the Perseus Vocabulary Tool, the DCC Greek Core List, and Middle Liddell (public domain). See `docs/COPYRIGHT.md` for sources and attribution.

## Development

- Node >= 22.18 required (native TypeScript type stripping). Zero npm dependencies.
- Run tests: `node --test "tests/*.test.ts"`
- CI runs on GitHub Actions (free for public repositories) and gates every deploy.

## License

MIT for code, CC BY-SA 4.0 for data. See `LICENSE` and `docs/COPYRIGHT.md`.

## Ecosystem

Part of the qtan-tran Greek learning ecosystem: [graecum-vn](https://github.com/qtan-tran/graecum-vn), [ancient-greek-toolkit](https://github.com/qtan-tran/ancient-greek-toolkit), [satzanalyse](https://github.com/qtan-tran/satzanalyse), [graecum-lexicon](https://github.com/qtan-tran/graecum-lexicon).
