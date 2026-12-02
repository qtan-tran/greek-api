/* helpers.ts - shared test fixtures: one Engine instance and a small
 * draft-07 JSON Schema validator (zero runtime dependencies, so the
 * suite runs with plain `node --test`).
 * Code: MIT License. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from '../src/engine/engine.ts';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const tsv = readFileSync(join(root, 'data', 'greek_core_dict.tsv'), 'utf8');
export const engine = new Engine(tsv);

/* ---- minimal draft-07 validator (types, enum, required, properties,
 * items, additionalProperties, internal $ref) ---- */

export function validate(schema: any, data: any, path?: string, rootSchema?: any): string[] {
  const errors: string[] = [];
  const p = path ?? '$';
  const rs = rootSchema ?? schema;
  walk(schema, data);
  return errors;

  function deref(s: any): any {
    if (s && typeof s === 'object' && typeof s.$ref === 'string' && s.$ref.startsWith('#/')) {
      let node = rs;
      for (const part of s.$ref.slice(2).split('/')) {
        node = node[part.replace(/~1/g, '/').replace(/~0/g, '~')];
      }
      return node;
    }
    return s;
  }

  function walk(sIn: any, d: any): void {
    const s = deref(sIn);
    if (!s || typeof s !== 'object') return;
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      const ok = types.some((t) => {
        if (t === 'object') return d !== null && typeof d === 'object' && !Array.isArray(d);
        if (t === 'array') return Array.isArray(d);
        if (t === 'string') return typeof d === 'string';
        if (t === 'integer') return typeof d === 'number' && Number.isInteger(d);
        if (t === 'number') return typeof d === 'number';
        if (t === 'boolean') return typeof d === 'boolean';
        if (t === 'null') return d === null;
        return true;
      });
      if (!ok) { errors.push(`${p}: expected type ${s.type}`); return; }
    }
    if (s.enum && !s.enum.some((v) => JSON.stringify(v) === JSON.stringify(d))) {
      errors.push(`${p}: ${JSON.stringify(d)} not in enum ${JSON.stringify(s.enum)}`);
    }
    if (Array.isArray(d)) {
      if (s.items) {
        for (let i = 0; i < d.length; i++) {
          const sub = validate(s.items, d[i], `${p}[${i}]`, rs);
          for (const e of sub) errors.push(e);
        }
      }
    } else if (d !== null && typeof d === 'object') {
      if (s.required) {
        for (const r of s.required) {
          if (!(r in d)) errors.push(`${p}: missing required property "${r}"`);
        }
      }
      if (s.properties) {
        for (const k of Object.keys(d)) {
          if (s.properties[k]) {
            const sub = validate(s.properties[k], d[k], `${p}.${k}`, rs);
            for (const e of sub) errors.push(e);
          } else if (s.additionalProperties === false) {
            errors.push(`${p}: unexpected property "${k}"`);
          }
        }
      }
    }
  }
}

export function loadSchema(relPath: string): any {
  return JSON.parse(readFileSync(join(root, relPath), 'utf8'));
}
