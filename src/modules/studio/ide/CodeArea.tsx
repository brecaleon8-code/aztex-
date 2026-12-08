import { forwardRef, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { highlight, lineCol, offsetOf, type Lang, type Tok } from '@/lib/studio/highlight';

export interface CodeAreaApi {
  /** Puts the caret at a 1-based line and column and scrolls it into view. */
  focusAt: (line: number, col?: number) => void;
  /** Types `text` at the caret (replacing any selection). */
  insert: (text: string) => void;
  focus: () => void;
}

const LINE_H = 22;

/** Tokens split into lines, so each line can carry its own background (current line, error line). */
function toLines(tokens: Tok[]): Tok[][] {
  const lines: Tok[][] = [[]];
  for (const t of tokens) {
    const parts = t.text.split('\n');
    parts.forEach((p, k) => {
      if (k > 0) lines.push([]);
      if (p) lines[lines.length - 1].push({ kind: t.kind, text: p });
    });
  }
  return lines;
}

/**
 * Studio's code editor: a plain textarea (so typing, selection, undo and IME behave natively) laid
 * over a coloured copy of the same text, with line numbers, the caret's line and any error line
 * highlighted. Tab indents, Enter keeps indentation, Ctrl+/ comments lines in scripts.
 */
export const CodeArea = forwardRef<
  CodeAreaApi,
  {
    value: string;
    onChange: (v: string) => void;
    lang: Lang;
    errorLine?: number;
    placeholder?: string;
    onCursor?: (pos: { line: number; col: number }) => void;
    label: string;
    testId?: string;
    compact?: boolean;
  }
>(function CodeArea({ value, onChange, lang, errorLine, placeholder, onCursor, label, testId, compact }, ref) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const [caretLine, setCaretLine] = useState<number | null>(null);
  const lines = useMemo(() => toLines(highlight(value, lang)), [value, lang]);

  const report = () => {
    const el = ta.current;
    if (!el) return;
    const pos = lineCol(el.value, el.selectionStart);
    setCaretLine(pos.line);
    onCursor?.(pos);
  };
  const sync = () => {
    const el = ta.current;
    if (!el) return;
    if (layer.current) layer.current.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    if (gutter.current) gutter.current.style.transform = `translateY(${-el.scrollTop}px)`;
  };
  /** Replace [a, b) with `text` and put the caret at `caret` (both through onChange, so undo sees one edit). */
  const edit = (a: number, b: number, text: string, caret: number, caretEnd = caret) => {
    onChange(value.slice(0, a) + text + value.slice(b));
    requestAnimationFrame(() => {
      ta.current?.setSelectionRange(caret, caretEnd);
      report();
    });
  };

  useImperativeHandle(ref, () => ({
    focusAt: (line, col = 1) => {
      const el = ta.current;
      if (!el) return;
      const off = offsetOf(el.value, line, col);
      el.focus();
      el.setSelectionRange(off, off);
      el.scrollTop = Math.max(0, (line - 4) * LINE_H);
      sync();
      report();
    },
    insert: (text) => {
      const el = ta.current;
      if (!el) return;
      const { selectionStart: a, selectionEnd: b } = el;
      el.focus();
      // A call snippet "fn(…)" lands with the caret inside the brackets.
      const inside = text.endsWith('()') ? a + text.length - 1 : a + text.length;
      edit(a, b, text, inside);
    },
    focus: () => ta.current?.focus(),
  }));

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b } = el;
    const lineStart = value.lastIndexOf('\n', a - 1) + 1;
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (e.shiftKey) {
        const strip = value.slice(lineStart, lineStart + 2).match(/^ {1,2}/)?.[0].length ?? 0;
        if (strip) edit(lineStart, lineStart + strip, '', Math.max(lineStart, a - strip), Math.max(lineStart, b - strip));
      } else edit(a, b, '  ', a + 2);
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const indent = value.slice(lineStart).match(/^ */)![0].length;
      const extra = /[{([]\s*$/.test(value.slice(lineStart, a)) ? 2 : 0;
      const ins = '\n' + ' '.repeat(indent + extra);
      edit(a, b, ins, a + ins.length);
    } else if (e.key === '/' && (e.ctrlKey || e.metaKey) && lang === 'script') {
      // Toggle // on every line the selection touches.
      e.preventDefault();
      const end = value.indexOf('\n', b === a ? b : b - 1);
      const blockEnd = end < 0 ? value.length : end;
      const block = value.slice(lineStart, blockEnd).split('\n');
      const commented = block.every((l) => !l.trim() || /^\s*\/\//.test(l));
      const next = block.map((l) => (!l.trim() ? l : commented ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// '))).join('\n');
      edit(lineStart, blockEnd, next, lineStart, lineStart + next.length);
    }
  };

  return (
    <div className={`ca ${compact ? 'compact' : ''}`} style={{ '--lh': `${LINE_H}px` } as React.CSSProperties}>
      <div className="ca-gutter" aria-hidden>
        <div ref={gutter}>
          {lines.map((_, i) => (
            <div key={i} className={`${errorLine === i + 1 ? 'err' : ''} ${caretLine === i + 1 ? 'cur' : ''}`}>
              {i + 1}
            </div>
          ))}
        </div>
      </div>
      <div className="ca-body">
        <div className="ca-layer" ref={layer} aria-hidden>
          {lines.map((toks, i) => (
            <div key={i} className={`ca-line ${errorLine === i + 1 ? 'err' : ''} ${caretLine === i + 1 ? 'cur' : ''}`}>
              {toks.length ? toks.map((t, k) => (t.kind === 'text' ? t.text : <span key={k} className={`tk-${t.kind}`}>{t.text}</span>)) : '​'}
            </div>
          ))}
        </div>
        {!value && placeholder && (
          <div className="ca-placeholder" aria-hidden>
            {placeholder}
          </div>
        )}
        <textarea
          ref={ta}
          className="ca-input"
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap="off"
          onChange={(e) => {
            onChange(e.target.value);
            report();
          }}
          onKeyDown={onKey}
          onKeyUp={report}
          onClick={report}
          onFocus={report}
          onBlur={() => setCaretLine(null)}
          onScroll={sync}
          aria-label={label}
          data-testid={testId}
        />
      </div>
    </div>
  );
});
