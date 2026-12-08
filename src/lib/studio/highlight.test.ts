import { describe, expect, it } from 'vitest';
import { highlight, lineCol, offsetOf } from './highlight';

const kinds = (src: string, lang: 'formula' | 'script') => highlight(src, lang).filter((t) => t.text.trim()).map((t) => `${t.kind}:${t.text.trim()}`);

describe('highlight', () => {
  it('formula: functions, series, numbers and keywords', () => {
    expect(kinds('cross_over(ema(close, 9), 30) and volume > 2', 'formula')).toEqual([
      'func:cross_over',
      'text:(',
      'func:ema',
      'text:(',
      'series:close',
      'text:,',
      'number:9',
      'text:),',
      'number:30',
      'text:)',
      'keyword:and',
      'series:volume',
      'op:>',
      'number:2',
    ]);
  });
  it('script: comments, strings, keywords, member calls', () => {
    const src = '// basis\nconst len = input("Length", 20)\nplot(ta.ema(close, len)) /* done */';
    const k = kinds(src, 'script');
    expect(k[0]).toBe('comment:// basis');
    expect(k).toContain('keyword:const');
    expect(k).toContain('string:"Length"');
    expect(k).toContain('func:input');
    expect(k).toContain('series:ta');
    expect(k).toContain('func:ema');
    expect(k[k.length - 1]).toBe('comment:/* done */');
  });
  it('never loses text, even mid-edit', () => {
    for (const src of ['const s = "unterminated\nplot(close', '/* open comment', '1.2.3e', 'x = `a\nb` + 1e-3', '']) {
      for (const lang of ['formula', 'script'] as const) expect(highlight(src, lang).map((t) => t.text).join('')).toBe(src);
    }
  });
  it('a digit inside a name is not a number', () => {
    expect(kinds('hlc3 + ema2(close, 3)', 'script')).toEqual(['series:hlc3', 'op:+', 'func:ema2', 'text:(', 'series:close', 'text:,', 'number:3', 'text:)']);
  });
});

describe('positions', () => {
  const src = 'one\ntwo three\nfour';
  it('offset ↔ line and column', () => {
    expect(lineCol(src, 0)).toEqual({ line: 1, col: 1 });
    expect(lineCol(src, 8)).toEqual({ line: 2, col: 5 });
    expect(offsetOf(src, 2, 5)).toBe(8);
    expect(offsetOf(src, 9, 1)).toBe(14);
    expect(offsetOf(src, 3, 99)).toBe(src.length);
  });
});
