/* golden.test.ts - golden corpus v0: John 1:1-5 (SBL/Nestle forms)
 * plus a Xenophon-style prose probe. Every form is hand-verified:
 * the corpus locks lemma, POS and tier so regressions in the engine
 * or the dictionary surface immediately.
 * Code: MIT License. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, validate, loadSchema } from './helpers.ts';
import { parse } from '../src/api.ts';

const parseSchema = loadSchema('schemas/parse-response.schema.json');

interface Expected {
  form: string;
  lemma: string | null; /* null = honestly ambiguous */
  pos?: string;
  tier?: 'exact' | 'key0' | 'key1' | 'ending';
}

/* John 1:1-5 */
const JOHN: Expected[] = [
  { form: 'ἐν', lemma: 'ἐν', pos: 'PREP', tier: 'exact' },
  { form: 'ἀρχῇ', lemma: 'ἀρχή', pos: 'N-1f', tier: 'key1' },
  { form: 'ἦν', lemma: 'εἰμί', tier: 'exact' },
  { form: 'ὁ', lemma: 'ὁ', pos: 'N-ART', tier: 'exact' },
  { form: 'λόγος', lemma: 'λόγος', pos: 'N-2m', tier: 'exact' },
  { form: 'καὶ', lemma: 'καί', pos: 'CONJ', tier: 'exact' },
  { form: 'πρὸς', lemma: 'πρός', pos: 'PREP', tier: 'exact' },
  { form: 'τὸν', lemma: 'ὁ', pos: 'N-ART', tier: 'exact' },
  { form: 'θεόν', lemma: 'θεός', pos: 'N-2m', tier: 'ending' },
  { form: 'θεός', lemma: 'θεός', pos: 'N-2m', tier: 'exact' },
  { form: 'οὗτος', lemma: 'οὗτος', pos: 'PRON-DEMO', tier: 'exact' },
  { form: 'πάντα', lemma: 'πᾶς', tier: 'ending' },
  { form: 'αὐτοῦ', lemma: 'αὐτοῦ', pos: 'PRON-PERS', tier: 'exact' },
  { form: 'ἐγένετο', lemma: 'γίγνομαι', tier: 'ending' },
  { form: 'χωρὶς', lemma: 'χωρίς', pos: 'PREP', tier: 'exact' },
  { form: 'οὐδὲ', lemma: 'οὐδέ', pos: 'CONJ', tier: 'exact' },
  { form: 'ἕν', lemma: 'εἷς', pos: 'NUM', tier: 'exact' },
  { form: 'ὃ', lemma: 'ὅς', pos: 'PRON-REL', tier: 'exact' },
  { form: 'γέγονε', lemma: 'γίγνομαι', tier: 'exact' },
  { form: 'αὐτῷ', lemma: 'αὐτός', pos: 'PRON-PERS', tier: 'ending' },
  { form: 'ζωή', lemma: 'ζωή', pos: 'N-1f', tier: 'exact' },
  { form: 'φῶς', lemma: 'φάος', pos: 'N-2n', tier: 'exact' },
  { form: 'ἀνθρώπων', lemma: 'ἄνθρωπος', tier: 'ending' },
  { form: 'σκοτίᾳ', lemma: 'σκότιος', tier: 'ending' },
  { form: 'φαίνει', lemma: 'φαίνω', tier: 'ending' },
  { form: 'αὐτό', lemma: 'αὐτός', pos: 'PRON-PERS', tier: 'exact' },
  { form: 'κατέλαβεν', lemma: 'λαμβάνω', tier: 'ending' },
  { form: 'δι’', lemma: 'διά', pos: 'PREP', tier: 'exact' }
];

/* Xenophon-style prose probe (Memorabilia flavour) */
const XENOPHON: Expected[] = [
  { form: 'Σωκράτης', lemma: 'Σωκράτης', pos: 'N-1m', tier: 'exact' },
  { form: 'ἔλεγεν', lemma: 'λέγω', tier: 'ending' },
  { form: 'ἀκούειν', lemma: 'ἀκούω', tier: 'ending' },
  { form: 'ἀνθρώπους', lemma: 'ἄνθρωπος', tier: 'ending' },
  { form: 'σοφίαν', lemma: 'σοφία', pos: 'N-1f', tier: 'ending' },
  { form: 'ἐβούλετο', lemma: 'βούλομαι', tier: 'ending' },
  { form: 'ἐδύνατο', lemma: 'δύναμαι', tier: 'ending' },
  { form: 'ποιεῖν', lemma: 'ποιέω', tier: 'ending' },
  { form: 'ἡμᾶς', lemma: 'ἡμεῖς', pos: 'PRON-PERS', tier: 'exact' },
  { form: 'καλῶς', lemma: 'καλῶς', pos: 'ADV', tier: 'exact' },
  { form: 'γιγνώσκει', lemma: 'γιγνώσκω', tier: 'ending' },
  { form: 'ἐμανθάνεν', lemma: 'μανθάνω', tier: 'ending' },
  { form: 'φίλος', lemma: 'φίλος', tier: 'exact' },
  { form: 'ἔργον', lemma: 'ἔργον', pos: 'N-2n', tier: 'exact' },
  { form: 'δίκαιον', lemma: 'δίκαιος', tier: 'ending' },
  { form: 'λέγοντας', lemma: 'λέγω', tier: 'ending' },
  { form: 'ἀλήθειαν', lemma: 'ἀλήθεια', tier: 'ending' },
  { form: 'ἐγίγνετο', lemma: 'γίγνομαι', tier: 'ending' }
];

/* honestly ambiguous forms: empty candidates, never a guess */
const AMBIGUOUS = ['τί', 'ξξξξ'];

const ALL = JOHN.concat(XENOPHON);

test('golden: corpus v0 covers at least 45 resolvable forms', () => {
  assert.ok(ALL.length >= 45, `expected >= 45 forms, got ${ALL.length}`);
});

for (const exp of ALL) {
  test(`golden: ${exp.form} -> ${exp.lemma}` + (exp.tier ? ` [${exp.tier}]` : ''), () => {
    const r = parse(engine, exp.form);
    /* every golden response validates against the published schema */
    assert.deepEqual(validate(parseSchema, r), [], 'response must validate');
    assert.equal(r.meta.ambiguous, false);
    assert.equal(r.candidates.length, 1);
    const c = r.candidates[0];
    assert.equal(c.lemma, exp.lemma);
    if (exp.pos) assert.equal(c.pos, exp.pos);
    if (exp.tier) assert.equal(c.tier, exp.tier);
  });
}

for (const form of AMBIGUOUS) {
  test(`golden: ${form} stays honestly ambiguous`, () => {
    const r = parse(engine, form);
    assert.deepEqual(validate(parseSchema, r), [], 'response must validate');
    assert.equal(r.candidates.length, 0);
    assert.equal(r.meta.ambiguous, true);
  });
}

/* spot-check features on representative forms */
test('golden: feature spot checks', () => {
  const checks: [string, Record<string, string>][] = [
    ['ἦν', { person: '3', number: 'singular', tense: 'imperfect', voice: 'active', mood: 'indicative' }],
    ['τὸν', { case: 'accusative', number: 'singular', gender: 'masculine' }],
    ['ἔχει', { person: '3', number: 'singular', tense: 'present', voice: 'active', mood: 'indicative' }],
    ['ἀρχῇ', { case: 'dative', number: 'singular' }],
    ['φῶς', { number: 'singular', gender: 'neuter' }],
    ['λέγοντας', { gender: 'masculine', tense: 'present', voice: 'active', mood: 'participle' }],
    ['ἐδύνατο', { person: '3', number: 'singular', tense: 'imperfect', voice: 'middle/passive', mood: 'indicative' }],
    ['κατέλαβεν', { person: '3', tense: 'imperfect', voice: 'active', mood: 'indicative' }],
    ['ἀνθρώπους', { case: 'accusative', number: 'plural', gender: 'masculine' }],
    ['ἕν', { number: 'singular', gender: 'neuter' }]
  ];
  for (const [form, want] of checks) {
    const r = parse(engine, form);
    assert.equal(r.candidates.length, 1, form);
    const f = r.candidates[0].features as Record<string, string>;
    for (const k of Object.keys(want)) {
      assert.equal(f[k], want[k], `${form}: feature ${k}`);
    }
  }
});
