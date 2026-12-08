import { beforeEach, describe, expect, it } from 'vitest';
import { sameAsSaved, useStudioUi, WELCOME, type Doc } from './useStudioUi';
import { uniqueName } from '@/modules/studio/ide/newDoc';

const ind = (id?: string, name = 'Spread'): Doc => ({ kind: 'indicator', draft: { id, name, lang: 'formula', formula: 'close - open', type: 'oscillator', color: '#fff' } });

beforeEach(() => {
  useStudioUi.setState({ tabs: [{ key: WELCOME, doc: null }], active: WELCOME, seq: 1, journal: [] });
});

describe('Studio tabs', () => {
  it('a saved document opens once; opening it again focuses its tab', () => {
    const ui = useStudioUi.getState();
    expect(ui.open(ind('a'))).toBe('indicator:a');
    ui.open(ind('b'));
    ui.open(ind('a'));
    const s = useStudioUi.getState();
    expect(s.tabs.map((t) => t.key)).toEqual([WELCOME, 'indicator:a', 'indicator:b']);
    expect(s.active).toBe('indicator:a');
  });
  it('new documents get their own keys and take their saved key on first save', () => {
    const ui = useStudioUi.getState();
    const k1 = ui.open(ind());
    const k2 = ui.open(ind());
    expect([k1, k2]).toEqual(['new:1', 'new:2']);
    ui.update(k1, { formula: 'high - low' });
    expect((useStudioUi.getState().tabs[1].doc!.draft as { formula: string }).formula).toBe('high - low');
    useStudioUi.getState().setActive(k1);
    useStudioUi.getState().saved(k1, ind('z'));
    const s = useStudioUi.getState();
    expect(s.tabs.map((t) => t.key)).toEqual([WELCOME, 'indicator:z', 'new:2']);
    expect(s.active).toBe('indicator:z');
  });
  it('closing picks the neighbour; closing the last tab brings Welcome back', () => {
    const ui = useStudioUi.getState();
    ui.close(WELCOME);
    const k = ui.open(ind('a'));
    useStudioUi.getState().close(k);
    expect(useStudioUi.getState().tabs).toEqual([{ key: WELCOME, doc: null }]);
    expect(useStudioUi.getState().active).toBe(WELCOME);
  });
  it('the journal keeps the newest first', () => {
    useStudioUi.getState().log('one');
    useStudioUi.getState().log('two', 'ok');
    expect(useStudioUi.getState().journal.map((j) => j.text)).toEqual(['two', 'one']);
  });
});

describe('unsaved changes', () => {
  it('compares only what is saved, with defaults filled in', () => {
    const saved = { id: 'a', name: 'Spread', formula: 'close - open', type: 'oscillator' as const, color: '#fff' };
    expect(sameAsSaved(ind('a'), saved)).toBe(true);
    expect(sameAsSaved({ ...ind('a'), draft: { ...ind('a').draft, color: '#000' } } as Doc, saved)).toBe(false);
    expect(sameAsSaved(ind(), undefined)).toBe(false);
    const st: Doc = { kind: 'strategy', draft: { id: 's', name: 'X', side: 'Long', entry: 'close > open', color: '#fff' } };
    expect(sameAsSaved(st, { id: 's', name: 'X', side: 'Long', entry: 'close > open', exit: '', tpPct: 0, slPct: 0, color: '#fff' })).toBe(true);
  });
  it('new names never clash', () => {
    expect(uniqueName('Untitled indicator', [])).toBe('Untitled indicator');
    expect(uniqueName('Untitled indicator', ['untitled indicator', 'Untitled indicator 2'])).toBe('Untitled indicator 3');
  });
});
