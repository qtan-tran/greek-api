# Accuracy program

Accuracy is the primary quality bar of this core: third-party developers build tools on top of it, so a wrong analysis damages everyone downstream. This document defines the CI gates that block deploys, the golden corpus program, and the published limits.

## CI gates (deploy-blocking)

| Gate | Rule |
|---|---|
| Engine tests | The full ported test suite (188 tests at Phase 1 entry) passes |
| Golden corpus | 100% of hand-verified forms resolve to the expected analysis |
| Paradigm coverage | Generated paradigms of the core vocabulary reach at least 99% exact-form hit rate; any miss is an ending-table bug, not noise |
| Sweep and fuzz | NFC vs NFD input, monotonic Greek, U+FFFD, empty string, over-length forms (above 256 characters), indeclinable forms (adverbs, particles, prepositions, interjections): no crashes, correct problem-details errors, schema-valid features |
| Repo integrity | Dictionary TSV invariants hold (line count, columns, NFC, uniqueness, forbidden characters) |

## Golden corpus

A growing set of hand-verified `(form, expected analysis)` pairs:

- Seed (Phase 1, landed): John 1:1-5 (28 forms) plus a Xenophon-style prose probe (18 forms), each locking lemma, POS and tier; 10 feature spot checks; honestly ambiguous forms (τί, Greek junk) locked as ambiguous. Every golden response must validate against `schemas/parse-response.schema.json`.
- Target (Phase 2 launch): 500+ verified pairs across all declensions, conjugations, voices, and moods.
- Every entry carries a reference (LSJ, Smyth, Perseus) so disputes are checkable.
- A regression test is mandatory for every bug fix: a fix without a test that would have caught the bug is not merged.

## Known limits (published, not hidden)

- **Stem collisions** resolve by frequency rank; rare collisions can surface a lower-ranked lemma.
- **Accent-folded collisions with proper names**: a genitive plural adjective can resolve to a same-spelled proper name at the accent-folded tier (ἀγαθῶν -> Ἀγάθων). The accent-preserving tier is checked first, so this only affects forms whose accents genuinely differ from the dictionary headword.
- **Contract-middle stem grades**: some contract middle forms resolve to the active-voice lemma when the middle lemma is not in the dictionary (χρῆσθαι -> χράω instead of χράομαι).
- **Ending-tier guesses are conf 1**: the ending reconstruction is a ranked guess; a homonymic ending can attach a form to an unrelated lemma of similar shape (τινά -> τίνω before the editorial fix; the indefinite-pronoun obliques are now editorial keys).
- **Second-declension -ον** reads as accusative; the nominative neuter reading (καλόν) is not distinguished by the ending table.
- **Ambiguous forms** (for example τί vs τι, or τύποι) return empty candidates with `meta.ambiguous: true` rather than a guess.
- **Feminine -ος nouns with masculine POS codes** exist in the source data: the lemma is correct, the suggested gender can be wrong.
- **Coverage boundary**: analyses are bounded by the 6,210-entry core dictionary until the Phase 4 expansion (graecum-lexicon batches, Middle Liddell headwords).
- **No full-sentence parsing**: the API analyzes one form at a time. Syntax and semantics belong to consumers such as satzanalyse.

## Reporting a wrong analysis

Open a GitHub issue with: the form, the response received, the expected analysis, and a citable reference (LSJ, Smyth, Perseus, or a textbook paradigm). Issues are triaged by tier: golden-corpus regressions first, coverage gaps second, cosmetic ranking complaints last.
