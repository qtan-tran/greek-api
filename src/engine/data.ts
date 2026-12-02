/* data.ts - editorial forms, preverbs and POS classes for the engine.
 * Code: MIT License. */

/* Editorial form keys (claimed below lemma keys): high-frequency
 * irregular forms the ending rules cannot rebuild. Value = lemma in
 * the dictionary. */
export const EXACT_EXTRA: Record<string, string> = {
  /* article oblique forms -> the article lemma (ὁ) */
  'τόν': 'ὁ', 'τοῦ': 'ὁ', 'τῷ': 'ὁ', 'τό': 'ὁ', 'οἱ': 'ὁ',
  'τούς': 'ὁ', 'τοῖς': 'ὁ', 'τῶν': 'ὁ', 'τήν': 'ὁ', 'τῆς': 'ὁ',
  'τῇ': 'ὁ', 'αἱ': 'ὁ', 'τάς': 'ὁ', 'ταῖς': 'ὁ', 'τά': 'ὁ',
  /* elisions, proclitic variants and the neuter αὐτό */
  'ἡ': 'ὁ', 'αὐτό': 'αὐτός',
  'δι’': 'διά', 'ὑπ’': 'ὑπό', 'ἐπ’': 'ἐπί', 'ἀπ’': 'ἀπό',
  'ἐξ’': 'ἐκ', 'ἀλλ’': 'ἀλλά', 'μετ’': 'μετά', 'παρ’': 'παρά',
  'κατ’': 'κατά', 'οὐκ': 'οὐ', 'οὐχ': 'οὐ',
  /* λαμβάνω second aorist (stems λαβ/λημ missing from the TSV) */
  'ἔλαβον': 'λαμβάνω', 'ἔλαβες': 'λαμβάνω', 'ἔλαβεν': 'λαμβάνω',
  'ἔλαβομεν': 'λαμβάνω', 'ἔλαβετε': 'λαμβάνω', 'ἐλάβομεν': 'λαμβάνω',
  'λαβεῖν': 'λαμβάνω', 'λαβέ': 'λαμβάνω', 'λάβε': 'λαμβάνω',
  'λαβών': 'λαμβάνω', 'λαβούσα': 'λαμβάνω', 'λαβόν': 'λαμβάνω',
  /* εἰμί family */
  'ἦ': 'εἰμί', 'ἦς': 'εἰμί', 'ἦν': 'εἰμί', 'ἦμεν': 'εἰμί', 'ἦτε': 'εἰμί',
  'ἦσαν': 'εἰμί', 'ἐστί': 'εἰμί', 'ἐστίν': 'εἰμί', 'εἰσί': 'εἰμί',
  'εἰσίν': 'εἰμί', 'ἔσομαι': 'εἰμί', 'ἔσῃ': 'εἰμί', 'ἐσόμεθα': 'εἰμί',
  'ἔσεσθε': 'εἰμί', 'ἔσονται': 'εἰμί',
  'οἶσθα': 'οἶδα', 'οἶδε': 'οἶδα',
  'φησί': 'φημί', 'φασί': 'φημί', 'φασίν': 'φημί',
  'γέγονε': 'γίγνομαι',
  /* φῶς: the Attic contracted form of φάος (light); claimed only at
   * the accent-preserving tiers, so it never shadows φώς "man". */
  'φῶς': 'φάος',
  /* relative pronoun obliques -> the lemma ὅς (the dict lists only
   * the nominative masculine; the neuter ὅ otherwise collides with
   * the article at the accent-folded tier). */
  'ὅ': 'ὅς', 'ὅν': 'ὅς', 'ἥν': 'ὅς', 'οὗ': 'ὅς', 'ᾧ': 'ὅς',
  'ἅ': 'ὅς', 'ἅς': 'ὅς', 'οἵ': 'ὅς', 'αἵ': 'ὅς', 'οἷς': 'ὅς',
  /* numeral εἷς obliques (ἕν would otherwise collide with ἐν at the
   * breathing-folded tier). */
  'ἕν': 'εἷς', 'ἕνα': 'εἷς', 'ἑνός': 'εἷς', 'ἑνί': 'εἷς',
  /* 1st/2nd person plural pronoun obliques -> the lemmas ἡμεῖς/ὑμεῖς */
  'ἡμῶν': 'ἡμεῖς', 'ἡμῖν': 'ἡμεῖς', 'ἡμᾶς': 'ἡμεῖς',
  'ὑμῶν': 'ὑμεῖς', 'ὑμῖν': 'ὑμεῖς', 'ὑμᾶς': 'ὑμεῖς',
  /* indefinite/interrogative pronoun obliques -> τις / τίς (the
   * enclitic obliques would otherwise be claimed by unrelated
   * ending-tier reconstructions, e.g. τινά -> τίνω). */
  'τινά': 'τις', 'τινάς': 'τις', 'τινός': 'τις', 'τινί': 'τις',
  'τινές': 'τις', 'τινῶν': 'τις', 'τισί': 'τις', 'τισίν': 'τις',
  'τίνα': 'τίς', 'τίνος': 'τίς', 'τίνι': 'τίς', 'τίνας': 'τίς',
  'τίσι': 'τίς', 'τίσιν': 'τίς'
};

/* Preverbs (accent-folded) for augment reconstruction: after a preverb
 * the augment epsilon may sit or the preverb vowel itself is
 * lengthened (κατέλυσε <- κατα + ε + λυσε). */
export const PREVERBS = ['προσ', 'υπερ', 'αντι', 'αμφι', 'περι', 'κατα', 'παρα',
  'μετα', 'δια', 'επι', 'υπο', 'απο', 'ανα', 'συν', 'προ', 'εισ',
  'εκ', 'εν', 'δυσ'];

export const TEMPORAL: [string, string][] = [
  ['ω', 'ο'], ['η', 'ε'], ['η', 'α'], ['ει', 'ι'], ['ευ', 'ευ']
];

/* Ending tables allowed for tier 3 per part of speech, plus endings
 * impossible for the entry's gender/class. This validation keeps a
 * neuter -μα noun from claiming "λε-λυ-κα" as 1st declension feminine. */
const T_NOUN12 = ['noun12'], T_NOUN3 = ['noun3'];
const T_NOUN_ALL = ['noun12', 'noun3'];
const T_VERB = ['verb', 'sig', 'theta', 'verbMid', 'part', 'perf'];
const T_ALL = T_NOUN_ALL.concat(T_VERB);

export interface PosClass { cls: string[]; bad: string[] }

export function classOf(pos: string): PosClass {
  if (pos === 'N-1f') return { cls: T_NOUN12, bad: ['οσ', 'ου', 'οι', 'οισ', 'ον', 'ε', 'ωσ', 'εισ', 'ουσ', 'ω'] };
  if (pos === 'N-1m') return { cls: T_NOUN12, bad: [] };
  if (pos === 'N-2f') return { cls: T_NOUN12, bad: [] };
  if (pos === 'N-2m') return { cls: T_NOUN12, bad: ['η', 'ησ', 'α', 'αι', 'αισ', 'ασ'] };
  if (pos === 'N-2n') return { cls: T_NOUN12, bad: ['η', 'ησ', 'αι', 'αισ', 'ασ'] };
  if (pos === 'N-3m') return { cls: T_NOUN3, bad: ['ιν'] };
  if (pos === 'N-3n') return { cls: T_NOUN3, bad: ['ασ', 'ιν', 'εισ', 'ησ', 'ωσ'] };
  if (pos === 'N-3f') return { cls: T_NOUN3, bad: [] };
  if (pos === 'ADJ-12') return { cls: T_NOUN12, bad: [] };
  if (pos === 'ADJ-3') return { cls: T_NOUN3, bad: ['ιν'] };
  if (/^N-/.test(pos)) return { cls: T_NOUN_ALL, bad: [] }; /* N-P etc. */
  if (/^V-/.test(pos)) return { cls: T_VERB, bad: [] };
  if (/^(PRON|NUM)/.test(pos)) return { cls: T_NOUN_ALL, bad: [] };
  return { cls: T_ALL, bad: [] };
}

/* Present-only endings: never combine with an augment-stripped
 * candidate (an augmented form is past-tense by definition). */
export const PRESENT_ONLY: Record<string, 1> = {
  'ουσιν': 1, 'ουσι': 1, 'ουμεν': 1, 'ετε': 1,
  'εισ': 1, 'ει': 1, 'ω': 1, 'ομαι': 1, 'εται': 1, 'ονται': 1,
  'ομεθα': 1, 'ειν': 1
};
