/* engine.test.ts - the ported satzanalyse Part 2 regression suite
 * (test-p2.js D/M/Q groups), one test per assertion, plus port-driven
 * additions. Tier names are locked to the API enum.
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine } from './helpers.ts';

function d(t: string) {
  return engine.lookup(t);
}
function m(t: string) {
  const e = d(t);
  return { hint: e ? engine.morph(t, e.entry) : null, entry: e };
}

/* D1 index built */
test('D1a: 6210 entries indexed', () => {
  assert.equal(engine.stats().entries, 6210);
});

/* D2 tier exact: lemma keys */
test('D2a: λόγος exact hit', () => {
  const r = d('λόγος');
  assert.ok(r);
  assert.equal(r!.entry.lemma, 'λόγος');
  assert.equal(r!.tier, 'exact');
});
test('D2b: exact hit is not derived', () => {
  assert.equal(d('λόγος')!.entry.derived, false);
});
test('D2c: article entry pos', () => {
  assert.equal(d('ὁ')!.entry.pos, 'N-ART');
});
test('D2d: article gloss', () => {
  assert.equal(d('ὁ')!.entry.gloss, 'the');
});
test('D2e: τῷ resolves to its own form-lemma', () => {
  assert.equal(d('τῷ')!.entry.lemma, 'τῷ');
});

/* D3 tier key0/key1: accent-folded */
test('D3a: accentless input matches (key0)', () => {
  const r = d('λογος');
  assert.equal(r!.entry.lemma, 'λόγος');
  assert.equal(r!.tier, 'key0');
});
test('D3b: grave/different accents match', () => {
  assert.equal(d('λόγῳ')!.entry.lemma, 'λόγος');
});
test('D3c: ἀρχή exact', () => {
  assert.equal(d('ἀρχή')!.entry.lemma, 'ἀρχή');
});

/* D4 tier ending: ending-stripped derivations */
test('D4a: ἔχει -> ἔχω', () => {
  const r = d('ἔχει');
  assert.equal(r!.entry.lemma, 'ἔχω');
  assert.equal(r!.entry.derived, true);
  assert.equal(r!.tier, 'ending');
});
test('D4b: φαίνεται -> φαίνω', () => {
  assert.equal(d('φαίνεται')!.entry.lemma, 'φαίνω');
});
test('D4c: γῆν -> γῆ', () => {
  assert.equal(d('γῆν')!.entry.lemma, 'γῆ');
});
test('D4d: ἐπέτρεπον -> ἐπιτρέπω (preverb + augment)', () => {
  assert.equal(d('ἐπέτρεπον')!.entry.lemma, 'ἐπιτρέπω');
});
test('D4e: ἦλθον -> ἔρχομαι (temporal augment)', () => {
  assert.equal(d('ἦλθον')!.entry.lemma, 'ἔρχομαι');
});
test('D4f: δέρματος -> δέρμα (-μα + τ stem)', () => {
  assert.equal(d('δέρματος')!.entry.lemma, 'δέρμα');
});
test('D4g: ὄρεσι -> ὄρος (Dat. Pl. -σι)', () => {
  assert.equal(d('ὄρεσι')!.entry.lemma, 'ὄρος');
});
test('D4h: ἀνδράσι -> ἀνήρ (vowel rebuild)', () => {
  assert.equal(d('ἀνδράσι')!.entry.lemma, 'ἀνήρ');
});
test('D4i: πόλιν -> πόλις', () => {
  assert.equal(d('πόλιν')!.entry.lemma, 'πόλις');
});
test('D4j: ἄνδρες -> ἀνήρ', () => {
  assert.equal(d('ἄνδρες')!.entry.lemma, 'ἀνήρ');
});
test('D4k: βασιλεῖ -> βασιλεύς', () => {
  assert.equal(d('βασιλεῖ')!.entry.lemma, 'βασιλεύς');
});
test('D4l: βασιλέως -> βασιλεύς', () => {
  assert.equal(d('βασιλέως')!.entry.lemma, 'βασιλεύς');
});
test('D4m: χάριν stays the dict lemma (prep, honest homonym)', () => {
  assert.equal(d('χάριν')!.entry.pos, 'PREP');
});
test('D4n: ἐκέλευσε -> κελεύω', () => {
  assert.equal(d('ἐκέλευσε')!.entry.lemma, 'κελεύω');
});
test('D4o: ἔγραφε -> γράφω', () => {
  assert.equal(d('ἔγραφε')!.entry.lemma, 'γράφω');
});
test('D4p: ἔγραψα -> γράφω (ψ rebuild)', () => {
  assert.equal(d('ἔγραψα')!.entry.lemma, 'γράφω');
});
test('D4q: ἔπραξεν -> πράσσω (ξ -> σσ)', () => {
  assert.equal(d('ἔπραξεν')!.entry.lemma, 'πράσσω');
});
test('D4r: ἐλύθη -> λύω (aor. pass.)', () => {
  assert.equal(d('ἐλύθη')!.entry.lemma, 'λύω');
});
test('D4s: λύειν -> λύω (inf.)', () => {
  assert.equal(d('λύειν')!.entry.lemma, 'λύω');
});

/* D5 contract verbs (V-2 vowel stems) */
test('D5a: τιμῶ -> τιμάω', () => {
  assert.equal(d('τιμῶ')!.entry.lemma, 'τιμάω');
});
test('D5b: τιμᾷ -> τιμάω', () => {
  assert.equal(d('τιμᾷ')!.entry.lemma, 'τιμάω');
});
test('D5c: τιμᾶτε -> τιμάω', () => {
  assert.equal(d('τιμᾶτε')!.entry.lemma, 'τιμάω');
});
test('D5d: τιμήσω -> τιμάω (η grade)', () => {
  assert.equal(d('τιμήσω')!.entry.lemma, 'τιμάω');
});
test('D5e: ποιεῖ -> ποιέω', () => {
  assert.equal(d('ποιεῖ')!.entry.lemma, 'ποιέω');
});
test('D5f: ποιῶ -> ποιέω', () => {
  assert.equal(d('ποιῶ')!.entry.lemma, 'ποιέω');
});
test('D5g: δηλοῖ -> δηλόω, no false lemma', () => {
  const r = d('δηλοῖ');
  assert.ok(r === null || r.entry.lemma === 'δηλόω');
});

/* D6 participles + perfect (reduplication) */
test('D6a: λέγων -> λέγω (part.)', () => {
  assert.equal(d('λέγων')!.entry.lemma, 'λέγω');
});
test('D6b: λέγουσα -> λέγω', () => {
  assert.equal(d('λέγουσα')!.entry.lemma, 'λέγω');
});
test('D6c: λέλυκα -> λύω (perf. + redup)', () => {
  assert.equal(d('λέλυκα')!.entry.lemma, 'λύω');
});
test('D6d: λέλυμαι -> λύω (perf. mid + redup)', () => {
  assert.equal(d('λέλυμαι')!.entry.lemma, 'λύω');
});
test('D6e: λελυμένος -> λύω (part. + redup)', () => {
  assert.equal(d('λελυμένος')!.entry.lemma, 'λύω');
});
test('D6f: γέγονε -> γίγνομαι (editorial)', () => {
  assert.equal(d('γέγονε')!.entry.lemma, 'γίγνομαι');
});

/* D7 editorial keys (εἰμί family etc.) */
test('D7a: ἦν -> εἰμί', () => {
  assert.equal(d('ἦν')!.entry.lemma, 'εἰμί');
});
test('D7b: ἦσαν -> εἰμί', () => {
  assert.equal(d('ἦσαν')!.entry.lemma, 'εἰμί');
});
test('D7c: ἐστίν -> εἰμί', () => {
  assert.equal(d('ἐστίν')!.entry.lemma, 'εἰμί');
});
test('D7d: εἰσίν -> εἰμί', () => {
  assert.equal(d('εἰσίν')!.entry.lemma, 'εἰμί');
});
test('D7e: ἦ resolves (homonym of εἰμί)', () => {
  assert.ok(d('ἦ') !== null);
});
test('D7e2: ἦ morph reads impf. of εἰμί', () => {
  const r = m('ἦ');
  assert.ok(r.hint);
  assert.equal(r.hint!.note, '1/3 Sg. impf. (εἰμί)');
});
test('D7f: ἔσται -> εἰμί', () => {
  assert.equal(d('ἔσται')!.entry.lemma, 'εἰμί');
});
test('D7g: εἶπεν -> ἔειπον or εἶπον', () => {
  const r = d('εἶπεν');
  assert.ok(r);
  assert.ok(r!.entry.lemma === 'εἶπον' || r!.entry.lemma === 'ἔειπον');
});
test('D7h: editorial keys are not derived', () => {
  assert.equal(d('ἦν')!.entry.derived, false);
});

/* D8 John 1:1 coverage */
test('D8a: John 1:1 tokens all resolve', () => {
  const john = ['ἐν', 'ἀρχῇ', 'ἦν', 'ὁ', 'λόγος', 'καὶ', 'πρὸς', 'τὸν', 'θεόν', 'θεός'];
  const hits = john.filter((t) => d(t)).length;
  assert.equal(hits, 10);
});
test('D8b: ἀρχῇ -> ἀρχή', () => {
  assert.equal(d('ἀρχῇ')!.entry.lemma, 'ἀρχή');
});
test('D8c: θεόν -> θεός', () => {
  assert.equal(d('θεόν')!.entry.lemma, 'θεός');
});

/* D9 ambiguity policy: AMB keys stay null */
test('D9a: τί ambiguous (τίς vs τις), no guess', () => {
  assert.equal(d('τί'), null);
});
test('D9b: τινά resolves or is null, never undefined', () => {
  const r = d('τινά');
  assert.ok(r === null || r.entry.lemma !== undefined);
});

/* M1 exact morphology (conf 2) */
test('M1a: τὸν article exact (grave folds)', () => {
  assert.equal(m('τὸν').hint!.note, 'Acc. Sg. m.');
});
test('M1b: conf 2 for exact forms', () => {
  assert.equal(m('τὸν').hint!.conf, 2);
});
test('M2a: ἦν exact analysis', () => {
  assert.equal(m('ἦν').hint!.note, '3 Sg. impf. (εἰμί)');
});
test('M2b: conf 2', () => {
  assert.equal(m('ἦν').hint!.conf, 2);
});
test('M3a: ἡμῶν pronoun', () => {
  assert.equal(m('ἡμῶν').hint!.note, 'Gen. Pl. 1st person');
});
test('M3b: τρεῖς numeral', () => {
  assert.equal(m('τρεῖς').hint!.note, 'three (Nom./Acc. m./f.)');
});

/* M2 invariable */
test('M4a: καὶ invariable', () => {
  assert.equal(m('καὶ').hint!.note, 'invariable form');
});
test('M4b: invariable conf 2', () => {
  assert.equal(m('καὶ').hint!.conf, 2);
});
test('M4c: indeclinable features stay schema-valid (no tense/mood)', () => {
  assert.deepEqual(m('καὶ').hint!.f, {});
});

/* M3 ending hints (conf 1) */
test('M5a: λόγου conf 1', () => {
  assert.equal(m('λόγου').hint!.conf, 1);
});
test('M5b: λόγου Gen. Sg.', () => {
  assert.equal(m('λόγου').hint!.note, 'Gen. Sg. (2nd decl.)');
});
test('M6a: λόγοις Dat. Pl.', () => {
  assert.equal(m('λόγοις').hint!.note, 'Dat. Pl. m. (2nd decl.)');
});
test('M7a: πόλεις 3rd pl.', () => {
  assert.ok(m('πόλεις').hint!.note.startsWith('Nom./Acc. Pl.'));
});
test('M8a: ἔχει 3 Sg.', () => {
  assert.equal(m('ἔχει').hint!.note, '3 Sg. pres. act.');
});
test('M9a: ἐλύθη aor. pass.', () => {
  assert.equal(m('ἐλύθη').hint!.note, '3 Sg. aor. pass.');
});
test('M10a: λέλυκα perf.', () => {
  assert.equal(m('λέλυκα').hint!.note, '1 Sg. perf. act.');
});
test('M11a: ἔγραψα aor. via ψ expand', () => {
  assert.equal(m('ἔγραψα').hint!.note, '1 Sg. aor. act.');
});

/* M4 iota subscript */
test('M12a: τιμᾷ iota hint', () => {
  assert.equal(m('τιμᾷ').hint!.note, '2 Sg. pres. mid./pass. (contract)');
});
test('M12b: τῷ exact first (article)', () => {
  assert.equal(m('τῷ').hint!.note, 'Dat. Sg. m./n.');
});

/* D21 MorphHint.end: the matched ending (folded: final sigma is stored
 * as sigma, exactly as the ending tables hold it; no dash) */
test('D21a: ending-scan hints carry the matched ending', () => {
  assert.equal(m('λόγου').hint!.end, 'ου');
  assert.equal(m('λόγοις').hint!.end, 'οισ');
});
test('D21b: exact, invariable and iota hints carry an empty end', () => {
  assert.equal(m('τὸν').hint!.end, '');
  assert.equal(m('καὶ').hint!.end, '');
  assert.equal(m('τιμᾷ').hint!.end, '');
});

/* M5 short tokens honour tier gates */
test('M13a: ὦ entry', () => {
  const r = d('ὦ');
  assert.ok(r);
});
test('M13b: μιν Homeric form entry', () => {
  assert.equal(m('μιν').entry!.entry.lemma, 'μιν');
});

/* Q1 philosophy: no fabricated hits */
test('Q1a: junk token null', () => {
  assert.equal(d('qqqq'), null);
});
test('Q1b: λόγος Nom.', () => {
  assert.equal(m('λόγος').hint!.note, 'Nom. Sg. m. (2nd decl.)');
});

/* D10 capital letters fold */
test('D10a: Ἐν capital folds to ἐν', () => {
  assert.equal(d('Ἐν')!.entry.lemma, 'ἐν');
});
test('D10b: Σωκράτης proper name', () => {
  assert.equal(d('Σωκράτης')!.entry.pos, 'N-1m');
});

/* D11 movable nu */
test('D11a: πολεσιν movable nu', () => {
  assert.equal(d('πόλεσιν')!.entry.lemma, 'πόλις');
});
test('D11b: πολεσι base', () => {
  assert.equal(d('πόλεσι')!.entry.lemma, 'πόλις');
});

/* D12 2nd-aorist / -mi stems, preverb + augment */
test('D12a: κατέλαβεν -> λαμβάνω', () => {
  assert.equal(d('κατέλαβεν')!.entry.lemma, 'λαμβάνω');
});
test('D12b: ἐδίδοσαν -> δίδωμι', () => {
  assert.equal(d('ἐδίδοσαν')!.entry.lemma, 'δίδωμι');
});
test('D12c: τίθεσαν -> τίθημι', () => {
  assert.equal(d('τίθεσαν')!.entry.lemma, 'τίθημι');
});
test('D12d: ἔστησαν -> ἵστημι', () => {
  assert.equal(d('ἔστησαν')!.entry.lemma, 'ἵστημι');
});

/* D13 -μα neuters are N-3n with -ματ stem */
test('D13a: δέρματος -> δέρμα', () => {
  assert.equal(d('δέρματος')!.entry.lemma, 'δέρμα');
});
test('D13b: σώματι -> σῶμα', () => {
  assert.equal(d('σώματι')!.entry.lemma, 'σῶμα');
});

/* D14 contracted -όω 3 Sg. beats the look-alike */
test('D14a: δηλοῖ -> δηλόω', () => {
  assert.equal(d('δηλοῖ')!.entry.lemma, 'δηλόω');
});

/* D15 αὐτός obliques via the -ος rule */
test('D15a: αὐτῷ -> αὐτός', () => {
  assert.equal(d('αὐτῷ')!.entry.lemma, 'αὐτός');
});
test('D15b: αὐτῶν -> αὐτός', () => {
  assert.equal(d('αὐτῶν')!.entry.lemma, 'αὐτός');
});

/* P1 additions: editorial fixes locked by the golden corpus work */
test('P1a: φῶς -> φάος (light), exact', () => {
  const r = d('φῶς');
  assert.equal(r!.entry.lemma, 'φάος');
  assert.equal(r!.tier, 'exact');
});
test('P1b: φώς (man) stays distinct at the accent-preserving tier', () => {
  assert.equal(d('φώς')!.entry.lemma, 'φώς');
  assert.equal(d('φώς')!.entry.pos, 'N-3m');
});
test('P1c: ὃ -> relative ὅς, not the article', () => {
  const r = d('ὃ');
  assert.equal(r!.entry.lemma, 'ὅς');
  assert.equal(r!.tier, 'exact');
});
test('P1d: ὃ morph reads neuter relative', () => {
  assert.equal(m('ὃ').hint!.note, 'Nom./Acc. Sg. n. (relative)');
});
test('P1e: ἕν -> numeral εἷς, not the preposition ἐν', () => {
  const r = d('ἕν');
  assert.equal(r!.entry.lemma, 'εἷς');
  assert.equal(r!.entry.pos, 'NUM');
});
test('P1f: ἐν still resolves to the preposition', () => {
  assert.equal(d('ἐν')!.entry.lemma, 'ἐν');
});
test('P1g: ἡμᾶς -> ἡμεῖς (1st person plural)', () => {
  assert.equal(d('ἡμᾶς')!.entry.lemma, 'ἡμεῖς');
});
test('P1h: ἀνθρώπους -> ἄνθρωποs (Acc. Pl. -ους)', () => {
  assert.equal(d('ἀνθρώπους')!.entry.lemma, 'ἄνθρωπος');
});
test('P1i: ἐδύνατο -> δύναμαι (contract alpha-stem impf.)', () => {
  assert.equal(d('ἐδύνατο')!.entry.lemma, 'δύναμαι');
});
test('P1j: σοφίαν -> σοφία (Acc. Sg. -αν)', () => {
  assert.equal(d('σοφίαν')!.entry.lemma, 'σοφία');
});
test('P1k: λέγοντας reads the participle, longest ending wins', () => {
  const r = m('λέγοντας');
  assert.equal(r.hint!.note, 'Acc. Pl. m. / Gen. Sg. m. pres. act. part.');
});
test('P1l: γέγονε morph reads the perfect', () => {
  assert.equal(m('γέγονε').hint!.note, '3 Sg. perf. act. (γίγνομαι)');
});
test('P1m: καλῶς (adverb) distinct from κάλως (reefing rope)', () => {
  assert.equal(d('καλῶς')!.entry.lemma, 'καλῶς');
  assert.equal(d('κάλως')!.entry.lemma, 'κάλως');
});
test('P1n: score contract: exact 100, key0 80, key1 60', () => {
  assert.equal(d('λόγος')!.score, 100);
  assert.equal(d('λογος')!.score, 80);
  assert.equal(d('ἀρχῇ')!.score, 60);
});
test('P1o: ending score is the reconstruction coverage', () => {
  const r = d('ἔχει');
  assert.ok(r!.score > 0 && r!.score < 60, 'ending score is a small coverage number');
});
