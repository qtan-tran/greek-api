/* strip-types.ts - the deterministic erasable-TS to JS transform that
 * builds the client bundle (public/bundle, Phase 3).
 *
 * Why hand-written instead of esbuild or tsc: the repository has zero
 * npm dependencies by design (D11) and the CI must be able to rebuild
 * the bundle with plain Node, exactly like index-gen. The engine is
 * erasable-only TypeScript already, so the transform is a bounded,
 * testable subset of the language: the full-dictionary parity sweep in
 * tests/bundle.test.ts locks the emitted JS against the TS engine.
 *
 * Handled constructs (the exact set used by src/engine and src/api):
 *   - "import type" statements (dropped)
 *   - interface blocks and "type X = ..." aliases (dropped)
 *   - parameter / return / variable / class-field annotations
 *   - optional parameters and optional class fields (opts?: T)
 *   - private/public/protected/readonly/static modifiers (dropped)
 *   - "as" casts ("as const", "x as T")
 *   - generic type arguments on "new Map<T>()" / "new Set<T>()"
 *   - import specifiers rewritten from .ts to .js
 * Code: MIT License. */

export function stripTypes(src: string): string {
  let out = removeTypeOnlyStatements(src);
  out = transformModule(out);
  return out;
}

/* ---- shared low-level scanner helpers -------------------------------- */

const ID_START = /[A-Za-z_$]/;
const ID_CHAR = /[A-Za-z0-9_$]/;

function isIdStart(ch: string): boolean { return ID_START.test(ch); }
function isIdChar(ch: string): boolean { return ID_CHAR.test(ch); }

/* Position of the previous significant (non-space, non-comment) char. */
function prevSig(s: string, i: number): string {
  let j = i - 1;
  while (j >= 0 && /\s/.test(s[j])) j--;
  return j >= 0 ? s[j] : '';
}

function startsWithAt(s: string, i: number, word: string): boolean {
  return s.startsWith(word, i);
}

function wordAt(s: string, i: number): string {
  let j = i;
  while (j < s.length && isIdChar(s[j])) j++;
  return s.slice(i, j);
}

function isBoundaryBefore(s: string, i: number): boolean {
  if (i === 0) return true;
  return !isIdChar(s[i - 1]);
}

/* ---- phase 1: drop type-only statements ------------------------------ */

function removeTypeOnlyStatements(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];

    /* strings, template literals, comments: copy verbatim */
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const end = skipLiteralOrComment(src, i);
      out += src.slice(i, end);
      i = end;
      continue;
    }

    /* "import type ...;" -> drop the whole statement */
    if (startsWithAt(src, i, 'import') && isBoundaryBefore(src, i)) {
      const after = i + 6;
      let j = after;
      while (j < n && /\s/.test(src[j])) j++;
      if (startsWithAt(src, j, 'type')) {
        let k = j;
        while (k < n && src[k] !== '\n' && src[k - 1] !== ';') k++;
        i = k;
        continue;
      }
    }

    /* "interface X {...}" (optionally after "export ") -> drop */
    if (startsWithAt(src, i, 'interface') && isBoundaryBefore(src, i)) {
      const word = wordAt(src, i);
      if (word === 'interface') {
        let k = i + word.length;
        while (k < n && src[k] !== '{') k++;
        let depth = 0;
        while (k < n) {
          const c = src[k];
          if (c === "'" || c === '"' || c === '`' || c === '/') {
            k = skipLiteralOrComment(src, k);
            continue;
          }
          if (c === '/' && src[k + 1] === '*') { k = skipLiteralOrComment(src, k); continue; }
          if (c === '{') depth++;
          else if (c === '}') { depth--; if (depth === 0) { k++; break; } }
          k++;
        }
        /* also swallow one trailing newline so no blank line remains */
        if (src[k] === '\n') k++;
        i = k;
        /* drop a preceding "export " on its own remainder of the line */
        out = out.replace(/\n[ \t]*export[ \t]*$/, '\n');
        continue;
      }
    }

    /* "type X = ...;" alias (optionally after "export ") -> drop */
    if (startsWithAt(src, i, 'type') && isBoundaryBefore(src, i) &&
        !startsWithAt(src, i, 'typeof')) {
      let j = i + 4;
      while (j < n && /\s/.test(src[j])) j++;
      if (isIdStart(src[j]) && !startsWithAt(src, j, 'interface')) {
        let k = j;
        while (k < n && isIdChar(src[k])) k++;
        let m = k;
        while (m < n && /\s/.test(src[m])) m++;
        if (src[m] === '=') {
          /* scan to the terminating ";" at bracket depth 0 */
          let depth = 0;
          let p = m + 1;
          while (p < n) {
            const c = src[p];
            if (c === "'" || c === '"' || c === '`') { p = skipLiteralOrComment(src, p); continue; }
            if (c === '/' && (src[p + 1] === '/' || src[p + 1] === '*')) { p = skipLiteralOrComment(src, p); continue; }
            if (c === '(' || c === '[' || c === '{') depth++;
            else if (c === ')' || c === ']') depth--;
            else if (c === '}') { depth--; }
            else if (c === '<') depth++;
            else if (c === '>' && depth > 0 && src[p - 1] !== '=') depth--;
            else if (c === ';' && depth === 0) { p++; break; }
            p++;
          }
          if (src[p] === '\n') p++;
          i = p;
          /* drop a preceding "export " on its own remainder of the line */
          out = out.replace(/\n[ \t]*export[ \t]*$/, '\n');
          continue;
        }
      }
    }

    /* "export " directly before a dropped statement is handled by the
     * statement scanners above; here copy "export" and move on. */
    out += ch;
    i++;
  }
  return out;
}

/* Copy a string literal, template literal, or comment starting at i,
 * returning the index just past it. For "/" decide comment vs regex
 * by the previous significant character. */
function skipLiteralOrComment(s: string, i: number): number {
  const ch = s[i];
  if (ch === '/') {
    if (s[i + 1] === '/') {
      let k = i + 2;
      while (k < s.length && s[k] !== '\n') k++;
      return k;
    }
    if (s[i + 1] === '*') {
      let k = s.indexOf('*/', i + 2);
      return k === -1 ? s.length : k + 2;
    }
    /* regex literal: scan to the unescaped "/", "[...]" is literal */
    let k = i + 1;
    let inClass = false;
    while (k < s.length) {
      if (s[k] === '\\') { k += 2; continue; }
      if (inClass) { if (s[k] === ']') inClass = false; }
      else if (s[k] === '[') inClass = true;
      else if (s[k] === '/') return k + 1;
      k++;
    }
    return s.length;
  }
  if (ch === "'" || ch === '"') {
    let k = i + 1;
    while (k < s.length) {
      if (s[k] === '\\') { k += 2; continue; }
      if (s[k] === ch) return k + 1;
      k++;
    }
    return s.length;
  }
  /* template literal with ${ } nesting */
  let k = i + 1;
  let depth = 0;
  while (k < s.length) {
    if (s[k] === '\\') { k += 2; continue; }
    if (depth === 0 && s[k] === '`') return k + 1;
    if (s[k] === '$' && s[k + 1] === '{') { depth++; k += 2; continue; }
    if (depth > 0) {
      if (s[k] === '{') depth++;
      else if (s[k] === '}') depth--;
    }
    k++;
  }
  return s.length;
}

/* A "/" at this position starts a regex (not division) when the
 * previous significant char cannot end an expression. */
function regexStarts(s: string, i: number): boolean {
  const p = prevSig(s, i);
  if (p === '') return true;
  if (isIdChar(p) || p === ')' || p === ']' || p === '"' || p === "'") return false;
  const before = s.lastIndexOf(p, i);
  return true;
}

/* ---- phase 2: strip annotations and modifiers ------------------------ */

interface Frame { kind: string; ternary: number }

function transformModule(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  const frames: Frame[] = [{ kind: '{', ternary: 0 }];
  let declPending = false;       /* after const/let/var, expecting NAME */
  let declMode = false;          /* after NAME, expecting annotation  */
  let expectClassBody = false;   /* saw "class"; next "{" is a class body */
  let memberStartPending = false; /* in class body, at a member start */

  const top = (): Frame => frames[frames.length - 1];

  while (i < n) {
    const ch = src[i];

    /* literals and comments: copy verbatim */
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = skipLiteralOrComment(src, i);
      out.push(src.slice(i, end));
      i = end;
      declMode = false;
      continue;
    }
    if (ch === '/') {
      const end = skipLiteralOrComment(src, i);
      out.push(src.slice(i, end));
      i = end;
      declMode = false;
      continue;
    }

    /* import statement: rewrite .ts -> .js specifiers */
    if (startsWithAt(src, i, 'import') && isBoundaryBefore(src, i)) {
      let k = i + 6;
      while (k < n && src[k] !== ';' && src[k] !== '\n') k++;
      if (src[k] === ';') k++;
      const stmt = src.slice(i, k).replace(/\.ts'/g, ".js'").replace(/\.ts"/g, '.js"');
      out.push(stmt);
      i = k;
      continue;
    }

    /* identifiers and keywords */
    if (isIdStart(ch)) {
      const word = wordAt(src, i);
      const after = i + word.length;

      /* inside a class body: detect member starts ({, }, ;, or start
       * before this word). memberStartPending survives a dropped
       * modifier keyword ("private foo: T"). */
      if (!memberStartPending && top().kind === 'class') {
        const p = prevSig(src, i);
        memberStartPending = p === '' || p === '{' || p === '}' || p === ';';
      }

      /* "class" keyword: next "{" pushed below opens a class body */
      if (word === 'class') {
        out.push(word);
        i = after;
        expectClassBody = true;
        memberStartPending = false;
        continue;
      }

      /* declaration keywords */
      if (word === 'const' || word === 'let' || word === 'var') {
        out.push(word);
        i = after;
        declPending = true;
        continue;
      }
      if (declPending) {
        /* the declared name */
        out.push(word);
        i = after;
        declPending = false;
        declMode = true;
        continue;
      }
      if (declMode && (word === 'Object' || word === 'new' || word === 'typeof')) {
        /* "const x = ..." handled at '=' below; nothing to do here */
      }

      /* class-member modifiers: drop */
      if (word === 'private' || word === 'public' || word === 'protected' ||
          word === 'readonly' || word === 'static' || word === 'declare') {
        let j = after;
        while (j < n && /\s/.test(src[j])) j++;
        if (isIdStart(src[j])) {
          i = j; /* skip keyword and the whitespace after it */
          continue;
        }
      }

      /* class field with annotation: "name: T" or "name?: T" at a
       * member start. Method names are followed by "(" or "<" and
       * fall through to the plain-identifier path. */
      if (memberStartPending) {
        let j = after;
        while (j < n && /\s/.test(src[j])) j++;
        if (src[j] === ':' || (src[j] === '?' && src[j + 1] === ':')) {
          out.push(word);
          i = after;
          declMode = true;
          memberStartPending = false;
          continue;
        }
      }

      /* "as" cast: drop keyword plus one simple type token */
      if (word === 'as' && (prevSig(src, i) === ']' || prevSig(src, i) === ')' ||
          prevSig(src, i) === '}' || isIdChar(prevSig(src, i)) || prevSig(src, i) === '')) {
        let j = after;
        while (j < n && /\s/.test(src[j])) j++;
        let k = j;
        while (k < n && (isIdChar(src[k]) || src[k] === '.')) k++;
        i = k;
        declMode = false;
        memberStartPending = false;
        continue;
      }

      /* "new X<...>(...)": drop the generic type arguments */
      if (word === 'new') {
        let j = after;
        while (j < n && /\s/.test(src[j])) j++;
        let k = j;
        while (k < n && isIdChar(src[k])) k++;
        let name = src.slice(j, k);
        if (src[k] === '<') {
          let angle = 0;
          while (k < n) {
            if (src[k] === '<') angle++;
            else if (src[k] === '>') { angle--; if (angle === 0) { k++; break; } }
            k++;
          }
        }
        out.push(word + ' ' + name);
        i = k;
        declMode = false;
        memberStartPending = false;
        continue;
      }

      /* plain identifier (including method names, keywords like
       * return/if/for/export/class/function/typeof) */
      out.push(word);
      i = after;
      declMode = false;
      memberStartPending = false;
      continue;
    }

    if (ch === ':') {
      if (declMode) {
        /* variable / class-field annotation: drop up to '=' or ';' */
        const spanEnd = typeSpanEnd(src, i + 1, ['=', ';']);
        i = spanEnd;
        declMode = false;
        continue;
      }
      if (prevSig(src, i) === ')') {
        /* return type after a parameter list (or after a parenthesized
         * arrow head ": T =>"): drop up to '{' or '=>' */
        i = typeSpanEnd(src, i + 1, ['{', '=>'], true);
        continue;
      }
      const t = top();
      if (t.kind === '(' && t.ternary === 0) {
        /* parameter annotation: drop up to ',' or ')' */
        i = typeSpanEnd(src, i + 1, [',', ')']);
        continue;
      }
      /* object literal key or ternary colon: keep */
      out.push(ch);
      i++;
      continue;
    }

    if (ch === '?') {
      const next = src[i + 1];
      if (next === ':') {
        /* optional parameter / field marker: drop "?" and treat the
         * following ":" as an annotation */
        const t = top();
        i++; /* skip '?' */
        if (declMode) {
          i = typeSpanEnd(src, i + 1, ['=', ';']);
          declMode = false;
        } else if (t.kind === '(' && t.ternary === 0) {
          i = typeSpanEnd(src, i + 1, [',', ')']);
        }
        continue;
      }
      if (next === '.' || next === '?') {
        out.push(src.slice(i, i + 2));
        i += 2;
        continue;
      }
      /* ternary question mark */
      top().ternary++;
      out.push(ch);
      i++;
      continue;
    }

    if (ch === '(' || ch === '[') {
      frames.push({ kind: ch, ternary: 0 });
      out.push(ch);
      i++;
      declMode = false;
      continue;
    }
    if (ch === '{') {
      frames.push({ kind: expectClassBody ? 'class' : '{', ternary: 0 });
      expectClassBody = false;
      out.push(ch);
      i++;
      declMode = false;
      continue;
    }
    if (ch === ')' || ch === ']') {
      if (frames.length > 1) frames.pop();
      out.push(ch);
      i++;
      declMode = false;
      continue;
    }
    if (ch === '}') {
      if (frames.length > 1) frames.pop();
      out.push(ch);
      i++;
      declMode = false;
      continue;
    }

    if (ch === '=') {
      if (declMode) declMode = false;
      if (src[i + 1] === '>') {
        /* arrow: clear pending ternary? no - ternary inside arrow head
         * params was already balanced; just emit */
        out.push('=>');
        i += 2;
        continue;
      }
      out.push(ch);
      i++;
      continue;
    }

    if (ch === ';' || ch === ',') {
      declMode = false;
      out.push(ch);
      i++;
      continue;
    }

    out.push(ch);
    i++;
  }
  return out.join('');
}

/* Find the index of the first end token at bracket depth 0 starting
 * from i (just past the ':'), skipping literals and comments. The
 * caller resumes copying at the returned index (end tokens like ','
 * and ')' are then processed by the main loop as syntax). For '=>' the
 * index points at the '=' so the main loop re-emits it.
 * braceStartsObjectType: when the span may legally begin with an
 * object-literal type ("{ a: 1 } | null {"), the first significant
 * "{" opens a type instead of ending the span (used for return
 * types, where the body brace is the end token). */
function typeSpanEnd(s: string, i: number, endTokens: string[], braceStartsObjectType = false): number {
  let depth = 0;
  let angle = 0;
  let k = i;
  let sawType = false;
  const n = s.length;
  while (k < n) {
    const c = s[k];
    if (c === "'" || c === '"' || c === '`' || (c === '/' && (s[k + 1] === '/' || s[k + 1] === '*'))) {
      k = skipLiteralOrComment(s, k);
      continue;
    }
    if (c === '(' || c === '[' || c === '{') {
      if (depth === 0 && endTokens.includes(c)) {
        if (!(c === '{' && braceStartsObjectType && !sawType)) return k;
      }
      depth++; k++; sawType = true; continue;
    }
    if (c === ')' || c === ']' || c === '}') {
      if (depth === 0 && (c === ')' && endTokens.includes(')'))) return k;
      depth--;
      k++;
      continue;
    }
    if (c === '<') { angle++; k++; continue; }
    if (c === '>') {
      if (s[k - 1] !== '=') { if (angle > 0) angle--; }
      k++;
      continue;
    }
    if (c === '=' && s[k + 1] === '>') {
      if (depth === 0 && angle === 0 && endTokens.includes('=>')) return k;
      k += 2;
      continue;
    }
    if (depth === 0 && angle === 0) {
      for (const t of endTokens) {
        if (t.length === 1 && c === t) return k;
      }
    }
    if (!/\s/.test(c)) sawType = true;
    k++;
  }
  return n;
}

/* ---- bundle module wrapper ------------------------------------------- */

/* One emitted bundle module: generated header + stripped JS. */
export function bundleModule(
  srcText: string, srcPath: string, engineVersion: string, dataVersion: string
): string {
  const header =
    '/* greek-api client bundle module. Generated by src/bundle-gen.ts\n' +
    ' * from ' + srcPath + ' (do not edit; regenerate instead).\n' +
    ' * engine ' + engineVersion + ' / data ' + dataVersion + '. MIT License. */\n';
  return header + stripTypes(srcText);
}
