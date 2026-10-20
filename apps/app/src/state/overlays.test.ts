import { describe, expect, it } from 'vitest';
import { closeInnermost, runsAtItsTurn, type KeyTurnState } from '../escape';
import { OVERLAYS } from './overlays';

/** Nothing open over the list: the Inbox, one task selected. */
const nothingOpen = (): KeyTurnState => ({
  screen: 'list', editor: null, sync: { dialog: null, addDevice: null, removeAsk: false }, ask: null, picker: null, editingId: null, entry: null,
  detailOpen: false, helpPane: null, quick: null, selection: ['a'], anchor: 'a',
});

/** How each overlay is open in the state, as the store opens it. A new overlay fails until it has one. */
const OPENERS: Record<string, (s: KeyTurnState) => void> = {
  'discard question': (s) => void (s.screen = 'editor', s.editor = { leaving: { kind: 'view', id: 'v' } }),
  'remove-sync question': (s) => void (s.screen = 'settings', s.sync.removeAsk = true),
  'add a device': (s) => void (s.screen = 'settings', s.sync.addDevice = 'warning'),
  'sync dialog': (s) => void (s.screen = 'settings', s.sync.dialog = { page: 'choose', tasks: 0, error: null }),
  question: (s) => void (s.ask = { tasks: 2 }),
  picker: (s) => void (s.screen = 'settings', s.picker = { kind: 'palette' }),
  screen: (s) => void (s.screen = 'settings'),
  'row editor': (s) => void (s.editingId = 'a'),
  'entry row': (s) => void (s.entry = { parent: null }),
  'detail pane': (s) => void (s.detailOpen = true),
  "Help's pane": (s) => void (s.helpPane = 'syntax'),
};

const opened = (name: string): KeyTurnState => {
  const s = nothingOpen();
  const open = OPENERS[name];
  if (!open) throw new Error(`No opener for the overlay "${name}".`);
  open(s);
  return s;
};

describe('the overlays over the list ([CMD-28], R-146)', () => {
  it('every overlay has an opener here', () => {
    expect(OVERLAYS.map((o) => o.name).filter((n) => !(n in OPENERS))).toEqual([]);
  });

  it.each(OVERLAYS.map((o) => [o.name, o] as const))('[CMD-28] %s: a queued key typed before it opened is dropped, or runs, as it says; a queued Esc closes it, not what is behind it', (_, overlay) => {
    const s = opened(overlay.name);
    expect(overlay.isOpen(s)).toBe(true);
    const before = JSON.stringify(s);
    expect(runsAtItsTurn(s, () => undefined, { keys: 'N', quickAtPress: 0, quickNow: 0 })).toBe(!overlay.takesTyped);
    expect(JSON.stringify(s)).toBe(before); // a dropped key changes nothing

    const closed: string[] = [];
    closeInnermost(s, () => (closed.push('screen'), (s.screen = 'list'))); // as `closeScreen` does
    expect(overlay.isOpen(s)).toBe(false);
    expect(closed).toEqual(overlay.name === 'screen' ? ['screen'] : []); // the screen behind a question or a picker stays
    expect(s.selection).toEqual(['a']);
  });

  it('[CMD-28] each is innermost over every overlay after it in the list', () => {
    OVERLAYS.forEach((inner, i) => {
      for (const outer of OVERLAYS.slice(i + 1)) {
        const s = opened(outer.name);
        OPENERS[inner.name]?.(s);
        if (!outer.isOpen(s)) continue; // opening the inner one replaced it (two screens)
        closeInnermost(s, () => (s.screen = 'list'));
        expect([inner.name, outer.name, inner.isOpen(s), outer.isOpen(s)]).toEqual([inner.name, outer.name, false, true]);
      }
    });
  });
});
