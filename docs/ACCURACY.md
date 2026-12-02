# Accuracy program

Accuracy is the primary quality bar of this core: third-party developers build tools on top of it, so a wrong analysis damages everyone downstream. This document defines the CI gates that block deploys, the golden corpus program, and the published limits.

## CI gates (deploy-blocking)

| Gate | Rule |
|---|---|
| Engine tests | The full ported test suite (186+ tests at Phase 1 entry) passes |
| Golden corpus | 100% of hand-verified forms resolve to the expected analysis |
| Paradigm coverage | Generated paradigms of the core vocabulary reach at least 99% exact-form hit rate; any miss is an ending-table bug, not noise |
| Sweep and fuzz | NFC vs NFD input, monotonic Greek, U+FFFD, empty string, over-length forms (above 256 characters), indeclinable forms (adverbs, particles, prepositions, interjections): no crashes, correct problem-details errors, schema-valid features |
| Repo integrity | Dictionary TSV invariants hold (line count, columns, NFC, uniqueness, forbidden characters) |

## Golden corpus

A growing set of hand-verified `(form, expected analysis)` pairs:

- Seed (Phase 1): the John 1:1-5 + Xenophon probe, 50/50 known dictionary hits, plus full paradigms of 50 core verbs and nouns.
- Target (Phase 2 launch): 500+ verified pairs across all declensions, conjugations, voices, and moods.
- Every entry carries a reference (LSJ, Smyth, Perseus) so disputes are checkable.
- A regression test is mandatory for every bug fix: a fix without a test that would have caught the bug is not merged.

## Known limits (published, not hidden)

- **Stem collisions** resolve by frequency rank; rare collisions can surface a lower-ranked lemma.
- **Ambiguous forms** (for example τί vs τι, or τύποι) return empty candidates with `meta.ambiguous: true` rather than a guess.
- **Feminine -ος nouns with masculine POS codes** exist in the source data: the lemma is correct, the suggested gender can be wrong.
- **Coverage boundary**: analyses are bounded by the 6,207-entry core dictionary until the Phase 4 expansion (graecum-lexicon batches, Middle Liddell headwords).
- **No full-sentence parsing**: the API analyzes one form at a time. Syntax and semantics belong to consumers such as satzanalyse.

## Reporting a wrong analysis

Open a GitHub issue with: the form, the response received, the expected analysis, and a citable reference (LSJ, Smyth, Perseus, or a textbook paradigm). Issues are triaged by tier: golden-corpus regressions first, coverage gaps second, cosmetic ranking complaints last.
