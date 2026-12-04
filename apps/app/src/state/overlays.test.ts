import { describe, expect, it } from 'vitest';
import { BURST_START, closeInnermost, keyTurn, type KeyTurnState } from '../escape';
import { ABOVE_THE_SCREEN, closeAboveScreen, SCREEN_OVERLAY, typingOverlayOpen, OVERLAYS } from './overlays';

/** Nothing open over the list: the Inbox, one task selected. */
const nothingOpen = (): KeyTurnState => ({
  screen: 'list',
  editor: null,
  eraseAsk: false,
  textSizePanel: false,
  repeatBuilder: null,
  sync: { dialog: null, addDevice: null, removeAsk: false, relay: null },
  ask: null,
  picker: null,
  editingId: null,
  entry: null,
  detailOpen: false,
  helpPane: null,
  quick: null,
  selecting: false,
  selection: ['a'],
  anchor: 'a',
});

/** How each overlay is open in the state, as the store opens it. A new overlay fails until it has one. */
const OPENERS: Record<string, (s: KeyTurnState) => void> = {
  'discard question': (s) => void ((s.screen = 'editor'), (s.editor = { leaving: { kind: 'view', id: 'v' } })),
  'erase question': (s) => void ((s.screen = 'settings'), (s.eraseAsk = true)),
  'remove-sync question': (s) => void ((s.screen = 'settings'), (s.sync.removeAsk = true)),
  'add a device': (s) =>
    void ((s.screen = 'settings'), (s.sync.relay = 'wss://relay.example'), (s.sync.addDevice = 'warning')), // drawn only while syncing
  'sync dialog': (s) => void ((s.screen = 'settings'), (s.sync.dialog = { page: 'choose', tasks: 0, error: null })),
  'text size panel': (s) => void ((s.screen = 'settings'), (s.textSizePanel = true)),
  question: (s) => void (s.ask = { tasks: 2 }),
  'repeat builder': (s) => void (s.repeatBuilder = { target: { selection: ['a'] }, subjects: [] }), // [UI-102] in the picker's place
  picker: (s) => void ((s.screen = 'settings'), (s.picker = { kind: 'palette' })),
  screen: (s) => void (s.screen = 'settings'),
  'row editor': (s) => void (s.editingId = 'a'),
  'entry row': (s) => void (s.entry = { parent: null }),
  'detail pane': (s) => void (s.detailOpen = true),
  "Help's pane": (s) => void (s.helpPane = 'syntax'),
  'selection mode': (s) => void (s.selecting = true), // [UI-85]
};

const opened = (name: string): KeyTurnState => {
  const s = nothingOpen();
  const open = OPENERS[name];
  if (!open) throw new Error(`No opener for the overlay "${name}".`);
  open(s);
  return s;
};

describe('the overlays over the list ([CMD-28], R-146)', () => {
  it("[CMD-28] a dialog's held keys go to the dialog: App.vue holds them below its own layer", () => {
    expect(OVERLAYS.filter((o) => o.holds === 'dialog').map((o) => o.name)).toEqual([]);
  });

  it('[CMD-32] [UI-94] whatever takes typing keeps the focus, every dialog that holds the keys among them: the list takes it back from nothing else, an open quick filter included (R-266, review F1 of 55f5359)', () => {
    for (const o of OVERLAYS) expect(typingOverlayOpen(opened(o.name)), o.name).toBe(o.takesTyped);
    expect(OVERLAYS.filter((o) => o.holds !== undefined && !o.takesTyped).map((o) => o.name)).toEqual([]);
    const filtering: KeyTurnState = { ...nothingOpen(), quick: { text: '' } };
    expect(typingOverlayOpen(filtering)).toBe(false); // it stays open while the list has the keys
    expect(typingOverlayOpen(nothingOpen())).toBe(false);
  });

  it('every overlay has an opener here', () => {
    expect(OVERLAYS.map((o) => o.name).filter((n) => !(n in OPENERS))).toEqual([]);
  });

  it.each(OVERLAYS.map((o) => [o.name, o] as const))(
    '[CMD-28] %s: a queued key typed before it opened is dropped, typed into it or run, as it says; a queued Esc closes it, not what is behind it',
    (_, overlay) => {
      const s = opened(overlay.name);
      expect(overlay.isOpen(s)).toBe(true);
      const before = JSON.stringify(s);
      expect(keyTurn(s, () => undefined, { keys: 'N', quickAtPress: 0, quickNow: 0 }, BURST_START).turn).toBe(
        overlay.takesTyped ? 'drop' : 'run',
      );
      // B-58: the character it types goes into a field that opened since; a question drops it
      expect(
        keyTurn(s, () => undefined, { keys: 'N', text: 'n', quickAtPress: 0, quickNow: 0 }, BURST_START).turn,
      ).toEqual(!overlay.takesTyped ? 'run' : overlay.field ? { type: 'n' } : 'drop');
      expect(JSON.stringify(s)).toBe(before); // a dropped key changes nothing

      const closed: string[] = [];
      closeInnermost(s, () => (closed.push('screen'), (s.screen = 'list'))); // as `closeScreen` does
      expect(overlay.isOpen(s)).toBe(false);
      expect(closed).toEqual(overlay.name === 'screen' ? ['screen'] : []); // the screen behind a question or a picker stays
      expect(s.selection).toEqual(overlay.name === 'selection mode' ? [] : ['a']); // [UI-85] leaving the mode empties it
    },
  );
});

describe('the repeat builder in Esc’s order (ADR 204 decision 14)', () => {
  it('[CMD-28] [UI-102] an Esc, queued or not, takes the builder back to its picker, on the tasks it holds (review F3 of 06020fe)', () => {
    const s = opened('repeat builder');
    const builder = s.repeatBuilder;
    closeInnermost(s, () => {});
    expect(s.repeatBuilder).toBeNull();
    expect(s.picker).toEqual({ kind: 'repeat', target: builder?.target });
    expect(s.pickerRepeat).toBe(builder?.subjects);
  });

  it('[UI-110] [CMD-51] before a view or task opens from outside the list, every question, dialog and picker over it closes; what belongs to the list stays (R-441, review F2 of c18cad5)', () => {
    const above = OVERLAYS.slice(0, OVERLAYS.indexOf(SCREEN_OVERLAY));
    expect(above.filter((o) => !ABOVE_THE_SCREEN.includes(o)).map((o) => o.name)).toEqual(['discard question']); // `leaveEditor`'s
    for (const o of ABOVE_THE_SCREEN) {
      const s = opened(o.name);
      closeAboveScreen(s, () => undefined);
      expect(
        ABOVE_THE_SCREEN.filter((a) => a.isOpen(s)).map((a) => a.name),
        o.name,
      ).toEqual([]);
    }
    const list = { ...opened('entry row'), editingId: 'a', detailOpen: true };
    closeAboveScreen(list, () => undefined);
    expect([list.entry, list.editingId, list.detailOpen]).toEqual([{ parent: null }, 'a', true]);
  });
});
