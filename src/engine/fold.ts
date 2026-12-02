/* fold.ts - Unicode folding keys for the greek-api engine.
 *
 * All keys are NFD-folded so decomposed (NFD) input matches NFC input.
 *   keyA  keeps accents (grave normalised to acute) - tier "exact"
 *   key0  drops pitch/quantity accents, keeps breathings, subscript iota
 *         and diaeresis (so ἤ / ἦ / ἥ stay distinct)
 *   key1  also drops breathings, subscript iota, diaeresis
 *   bk    bare letters only (final ς normalised to σ)
 *
 * Every ending or pattern compared against folded strings must use σ,
 * never final ς. Code: MIT License. */

const ACC = /[\u0300\u0301\u0302\u0311\u0340\u0341\u0342\u030C\u0304\u0306]/g;
const BREATH = /[\u0313\u0314\u0345\u0308]/g;
const MARKS = /[\u0300-\u036F]/g;
const ELISION = /[\u2019\u02BC']+$/;

export const VOWELS = 'αεηιουω';

export function nfd(s: string): string {
  return String(s).toLowerCase().normalize('NFD');
}

export function keyA(s: string): string {
  return nfd(s).replace(/\u0300/g, '\u0301').replace(ELISION, '').replace(/ς/g, 'σ');
}

export function key0(s: string): string {
  return keyA(s).replace(ACC, '');
}

export function key1(s: string): string {
  return key0(s).replace(BREATH, '');
}

export function bk(s: string): string {
  return nfd(s).replace(MARKS, '').replace(ELISION, '').replace(/ς/g, 'σ');
}

export function isV(ch: string): boolean {
  return VOWELS.indexOf(ch) >= 0;
}

/* normalized form per docs/API.md: NFC + lowercase + grave-to-acute.
 * Diacritics are kept. */
export function normalizeForm(s: string): string {
  return String(s).normalize('NFC').toLowerCase().normalize('NFD')
    .replace(/\u0300/g, '\u0301').normalize('NFC');
}
