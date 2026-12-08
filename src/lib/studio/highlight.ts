/**
 * Syntax colouring for Studio's two languages: the formula language and sandboxed JavaScript.
 * A small hand-written scanner rather than a grammar: it only has to tell comments, strings,
 * numbers, keywords, function calls and price series apart, and it must never throw, because it
 * runs on every keystroke over half-typed code.
 */

export type Lang = 'formula' | 'script';
export type TokenKind = 'comment' | 'string' | 'number' | 'keyword' | 'func' | 'series' | 'op' | 'text';
export interface Tok {
  kind: TokenKind;
  text: string;
}

const JS_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'of', 'in', 'new', 'break', 'continue',
  'switch', 'case', 'default', 'true', 'false', 'null', 'undefined', 'typeof', 'this', 'throw', 'try', 'catch', 'finally',
]);
const FORMULA_KEYWORDS = new Set(['and', 'or', 'not']);
/** Price data every script and formula can read. */
const SERIES = new Set(['open', 'high', 'low', 'close', 'volume', 'time', 'hl2', 'hlc3', 'ohlc4', 'n', 'ta', 'na']);

/** Splits `src` into coloured tokens. Joining the tokens' text gives back `src` exactly. */
export function highlight(src: string, lang: Lang): Tok[] {
  const out: Tok[] = [];
  const push = (kind: TokenKind, text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && (kind === 'text' || kind === 'op')) last.text += text;
    else out.push({ kind, text });
  };
  const keywords = lang === 'script' ? JS_KEYWORDS : FORMULA_KEYWORDS;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const rest = src.slice(i);
    // Comments (scripts only): line and block.
    if (lang === 'script' && rest.startsWith('//')) {
      const end = src.indexOf('\n', i);
      const stop = end < 0 ? src.length : end;
      push('comment', src.slice(i, stop));
      i = stop;
      continue;
    }
    if (lang === 'script' && rest.startsWith('/*')) {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      push('comment', src.slice(i, stop));
      i = stop;
      continue;
    }
    // Strings (scripts only), up to the closing quote or the end of the line.
    if (lang === 'script' && (c === '"' || c === "'" || c === '`')) {
      let j = i + 1;
      while (j < src.length && src[j] !== c && (c === '`' || src[j] !== '\n')) j += src[j] === '\\' ? 2 : 1;
      const stop = Math.min(src.length, j + 1);
      push('string', src.slice(i, stop));
      i = stop;
      continue;
    }
    // Numbers: 12, 1.5, .5, 1e-3.
    const num = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(rest);
    if (num && !/[A-Za-z_$]/.test(src[i - 1] ?? '')) {
      push('number', num[0]);
      i += num[0].length;
      continue;
    }
    // Words: keyword, series, a function call (followed by "("), or a plain name.
    const word = /^[A-Za-z_$][\w$]*/.exec(rest);
    if (word) {
      const w = word[0];
      const after = src.slice(i + w.length).match(/^\s*\(/);
      const member = src[i - 1] === '.';
      push(keywords.has(w) ? 'keyword' : after ? 'func' : SERIES.has(w) && !member ? 'series' : 'text', w);
      i += w.length;
      continue;
    }
    push(/[-+*/%<>=!&|^~?:]/.test(c) ? 'op' : 'text', c);
    i++;
  }
  return out;
}

/** 1-based line and column of a 0-based character offset. */
export function lineCol(src: string, pos: number): { line: number; col: number } {
  const before = src.slice(0, Math.max(0, Math.min(pos, src.length)));
  const lines = before.split('\n');
  return { line: lines.length, col: lines[lines.length - 1].length + 1 };
}

/** 0-based character offset of a 1-based line and column (clamped to the text). */
export function offsetOf(src: string, line: number, col = 1): number {
  const lines = src.split('\n');
  const l = Math.max(1, Math.min(line, lines.length));
  let off = 0;
  for (let k = 0; k < l - 1; k++) off += lines[k].length + 1;
  return off + Math.max(0, Math.min(col - 1, lines[l - 1].length));
}
