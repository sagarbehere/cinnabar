import { describe, expect, it } from 'vitest';
import {
  BURST_START,
  closeInnermost,
  keyTurn,
  typesAheadAtPress,
  type Burst,
  type EscState,
  type KeyTurnState,
  type QueuedKey,
} from './escape';
import { typingOverlay } from './state/overlays';

const closedDialogs = () => ({
  editor: null,
  eraseAsk: false,
  textSizePanel: false,
  repeatBuilder: null,
  sync: { dialog: null, addDevice: null, removeAsk: false, relay: null },
});
const open = (): EscState => ({
  ...closedDialogs(),
  screen: 'list',
  ask: { tasks: 1 },
  picker: { kind: 'tags' },
  editingId: 'a',
  entry: { parent: null },
  detailOpen: true,
  helpPane: 'syntax',
  selecting: false,
  selection: ['a'],
  anchor: 'a',
});

describe('what Esc closes ([CMD-28])', () => {
  it('[CMD-28] [UI-74] the innermost thing first, one per Esc: the question, a picker, the row editor, the entry row, the pane, Help’s pane, then the selection and where an extension starts', () => {
    const s = open();
    const closed: string[] = [];
    const snapshot = () => JSON.stringify(s);
    for (let i = 0; i < 7; i++) {
      const before = snapshot();
      closeInnermost(s, () => closed.push('screen'));
      expect(snapshot()).not.toBe(before);
    }
    expect(s).toEqual({
      ...closedDialogs(),
      screen: 'list',
      ask: null,
      picker: null,
      editingId: null,
      entry: null,
      detailOpen: false,
      helpPane: null,
      selecting: false,
      selection: [],
      anchor: null,
    });
    expect(closed).toEqual([]);
  });

  it('[CMD-28] [CMD-32] a question and a picker before the screen they are over; the screen before anything inside the list', () => {
    const s = { ...open(), screen: 'settings' };
    const closed: string[] = [];
    closeInnermost(s, () => closed.push('screen'));
    closeInnermost(s, () => closed.push('screen'));
    expect([s.ask, s.picker, closed]).toEqual([null, null, []]);
    closeInnermost(s, () => closed.push('screen'));
    expect(closed).toEqual(['screen']);
    expect(s.entry).not.toBeNull();
  });

  it('[CMD-28] the entry row before the pane behind it', () => {
    const s: EscState = { ...open(), ask: null, picker: null, editingId: null };
    closeInnermost(s, () => undefined);
    expect([s.entry, s.detailOpen]).toEqual([null, true]);
  });
});

describe('what a key queued behind one that opens a field does at its turn ([CMD-28])', () => {
  const list = (over: Partial<KeyTurnState> = {}): KeyTurnState => ({
    ...open(),
    ask: null,
    picker: null,
    editingId: null,
    entry: null,
    quick: null,
    ...over,
  });
  /** What one key does at its turn, in the burst given (a burst of its own by default). */
  const turn = (s: KeyTurnState, key: QueuedKey, burst: Burst = BURST_START) =>
    keyTurn(s, () => undefined, key, burst).turn;
  const typed: Burst = { dropped: false, typedHere: true }; // a character of the burst went into the field open now

  it('[CMD-28] [CMD-47] a key pressed before the quick filter opened is no shortcut; Esc still acts', () => {
    const s = list({ quick: { focus: 1 } });
    expect(turn(s, { keys: 'D', quickAtPress: 0, quickNow: 1 })).toBe('drop');
    expect(turn(s, { keys: 'Escape', quickAtPress: 0, quickNow: 1 })).toBe('run');
  });

  it('[CMD-28] B-95 (review F1–F3 of c045c61): a key pressed in a field is the field’s at its turn, never a shortcut; behind typed characters a picker’s ↓ and the entry row’s ⇧Enter act there', () => {
    const quick = list({ quick: { focus: 1 } }); // the quick filter: no overlay, its field has the focus
    const fromField = { fromField: { pressedIn: undefined }, quickAtPress: 1, quickNow: 1 };
    expect(turn(quick, { keys: 'x', text: 'x', ...fromField })).toEqual({ type: 'x' });
    expect(turn(quick, { keys: 'Backspace', ...fromField })).toEqual({ press: 'Backspace' });
    expect(turn(quick, { keys: 'Tab', ...fromField })).toBe('drop');
    expect(turn(quick, { keys: 'Escape', ...fromField })).toBe('run'); // Esc still closes what is innermost
    const picker = list({ picker: { kind: 'palette' } as KeyTurnState['picker'] });
    const behind = { behindTyped: true, quickAtPress: 0, quickNow: 0 };
    expect(turn(picker, { keys: 'ArrowDown', ...behind }, typed)).toEqual({ press: 'ArrowDown' });
    expect(turn(picker, { keys: 'ArrowDown', quickAtPress: 0, quickNow: 0 })).toBe('drop'); // none typed before it
    expect(turn(picker, { keys: 'ArrowDown', ...behind })).toBe('drop'); // none of its burst typed into this field
    expect(turn(list({ entry: { parent: null } }), { keys: 'Shift+Enter', ...behind }, typed)).toEqual({
      press: 'Shift+Enter',
    });
    // behind a key the burst dropped (a Tab, a ←), Enter and ⇧Enter choose nothing the person didn't see; ⌫ still acts
    const afterDrop: Burst = { dropped: true, typedHere: true };
    for (const keys of ['Enter', 'Shift+Enter'])
      expect(turn(picker, { keys, ...behind }, afterDrop), keys).toBe('drop');
    expect(turn(picker, { keys: 'Backspace', ...behind }, afterDrop)).toEqual({ press: 'Backspace' });
    expect(turn(quick, { keys: 'Enter', ...fromField, behindTyped: true }, afterDrop)).toBe('drop');
  });

  it('[CMD-28] B-192: a key pressed in a picker’s field that a key before it closed acts on what is open at its turn; while the field is open it is still the field’s', () => {
    const palette = list({ picker: { kind: 'palette' } as KeyTurnState['picker'] });
    const pressedIn = typingOverlay(palette); // as at the press: the palette had opened at ⌘K's turn
    const undo = { keys: 'Mod+Z', fromField: { pressedIn }, quickAtPress: 0, quickNow: 0 };
    expect(turn(palette, undo)).toBe('drop'); // the palette still open: no shortcut
    expect(turn(list(), undo)).toBe('run'); // an Esc before it closed the palette: ⌘Z undoes
    expect(turn(list(), { ...undo, keys: 'x', text: 'x' })).toBe('run'); // as had the field closed at once
    const quick = list({ quick: { focus: 1 } }); // a field no overlay holds stays the field's (B-95)
    expect(turn(quick, { ...undo, fromField: { pressedIn: undefined } })).toBe('drop');
  });

  it('[CMD-28] a key pressed while the filter was open, queued behind its close and a reopening F, is no shortcut either', () => {
    // The component's own focus key restarts at 1 when the filter reopens; the count of requests doesn't.
    expect(
      turn(list({ quick: { focus: 1 } }), {
        keys: 'D',
        quickAtPress: 1,
        quickNow: 2,
      }),
    ).toBe('drop');
  });

  it('[CMD-28] a key pressed while the filter was open, after its field took the focus, runs: the list is in use', () => {
    expect(
      turn(list({ quick: { focus: 2 } }), {
        keys: 'X',
        quickAtPress: 2,
        quickNow: 2,
      }),
    ).toBe('run');
    expect(turn(list(), { keys: 'X', quickAtPress: 0, quickNow: 3 })).toBe('run'); // closed since
  });

  it('[CMD-28] B-58: a character pressed before the quick filter, the entry row or a picker opened goes into it; Enter, an arrow and Esc don’t', () => {
    expect(
      turn(list({ quick: { focus: 1 } }), {
        keys: 'Shift+B',
        text: 'B',
        quickAtPress: 0,
        quickNow: 1,
      }),
    ).toEqual({ type: 'B' });
    expect(
      turn(list({ entry: { parent: null } }), {
        keys: 'N',
        text: 'n',
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toEqual({ type: 'n' });
    expect(
      turn(list({ picker: { kind: 'tags' } }), {
        keys: 'Space',
        text: ' ',
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toEqual({ type: ' ' });
    for (const keys of ['Enter', 'ArrowDown'])
      expect(
        turn(list({ entry: { parent: null } }), {
          keys,
          quickAtPress: 0,
          quickNow: 0,
        }),
      ).toBe('drop');
    expect(
      turn(list({ quick: { focus: 1 } }), {
        keys: 'Escape',
        quickAtPress: 0,
        quickNow: 1,
      }),
    ).toBe('run');
  });

  it('[CMD-28] B-58: a character for a question is dropped (a letter can be its answer); with nothing open it runs, as a shortcut or as nothing', () => {
    expect(
      turn(list({ ask: { tasks: 2 } }), {
        keys: 'O',
        text: 'o',
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toBe('drop');
    expect(turn(list(), { keys: 'B', text: 'b', quickAtPress: 0, quickNow: 0 })).toBe('run');
  });

  it('[CMD-28] a key pressed before a picker opened is dropped; an Esc closes the picker', () => {
    const s = list({ picker: { kind: 'tags' } });
    expect(turn(s, { keys: 'D', quickAtPress: 0, quickNow: 0 })).toBe('drop');
    expect(s.picker).not.toBeNull();
    expect(turn(s, { keys: 'Escape', quickAtPress: 0, quickNow: 0 })).toBe('closed'); // it acted: no key the burst dropped, so an Enter behind it in the burst still acts
    expect(s.picker).toBeNull();
  });
});

describe('what a key leaves of its burst for the key behind it ([CMD-28])', () => {
  const picker = (): KeyTurnState => ({
    ...open(),
    ask: null,
    editingId: null,
    entry: null,
    picker: { kind: 'palette' } as KeyTurnState['picker'],
    quick: null,
  });
  const nothingOpen = (): KeyTurnState => ({ ...picker(), picker: null, helpPane: null, detailOpen: false });
  const behind = (keys: string, text?: string): QueuedKey => ({
    keys,
    behindTyped: true,
    quickAtPress: 0,
    quickNow: 0,
    ...(text === undefined ? {} : { text }),
  });
  const typed: Burst = { dropped: false, typedHere: true };
  const dropped: Burst = { dropped: true, typedHere: false };
  const after = (s: KeyTurnState, key: QueuedKey, burst: Burst) => keyTurn(s, () => undefined, key, burst);

  it.each([
    ['typed', typed],
    ['dropped', dropped],
  ] as const)(
    '[CMD-28] from a burst with a key %s: Esc that closed, a shortcut that ran: the next field starts afresh',
    (_, burst) => {
      expect(after(picker(), behind('Escape'), burst)).toEqual({ turn: 'closed', burst: BURST_START });
      expect(after(nothingOpen(), behind('X'), burst)).toEqual({ turn: 'run', burst: BURST_START });
    },
  );

  it('[CMD-28] a dropped key marks the burst; one not behind characters typed ahead starts a burst of its own', () => {
    expect(after(picker(), behind('Tab'), typed)).toEqual({ turn: 'drop', burst: { dropped: true, typedHere: true } });
    expect(after(picker(), behind('Tab'), dropped)).toEqual({ turn: 'drop', burst: dropped });
    const alone = { keys: 'Enter', quickAtPress: 0, quickNow: 0 };
    expect(after(picker(), alone, { dropped: true, typedHere: true })).toEqual({ turn: 'drop', burst: BURST_START });
  });

  it('[CMD-28] a character typed into the field lets Enter act there; an Enter that acted needs characters of its own behind it', () => {
    expect(after(picker(), behind('A', 'a'), dropped)).toEqual({
      turn: { type: 'a' },
      burst: { dropped: true, typedHere: true },
    });
    expect(after(picker(), behind('Enter'), typed)).toEqual({ turn: { press: 'Enter' }, burst: BURST_START });
    expect(after(picker(), behind('Backspace'), typed)).toEqual({ turn: { press: 'Backspace' }, burst: typed });
    const both: Burst = { dropped: true, typedHere: true };
    expect(after(picker(), behind('Backspace'), both)).toEqual({ turn: { press: 'Backspace' }, burst: both }); // a ⌫ keeps the drop
    expect(after(picker(), behind('A', 'a'), typed)).toEqual({ turn: { type: 'a' }, burst: typed });
    expect(after(picker(), behind('Enter'), { dropped: true, typedHere: true })).toEqual({
      turn: 'drop',
      burst: { dropped: true, typedHere: true },
    });
  });
});

describe('whether a character pressed on the list waits for a field (B-58, review F1 of c4226d6)', () => {
  const list = (over: Partial<KeyTurnState & { drag: unknown }> = {}): KeyTurnState & { drag: unknown } => ({
    ...open(),
    ask: null,
    picker: null,
    editingId: null,
    entry: null,
    helpPane: null,
    detailOpen: false,
    quick: null,
    drag: null,
    ...over,
  });

  it('[CMD-28] one no scope took waits; one a scope ran doesn’t', () => {
    expect(typesAheadAtPress('none', list())).toBe(true);
    expect(typesAheadAtPress('ran', list({ entry: { parent: null } }))).toBe(false);
  });

  it('[CMD-28] one kept for a field not yet focused waits: a picker, the row editor, the entry row', () => {
    for (const over of [{ picker: { kind: 'palette' } }, { editingId: 'a' }, { entry: { parent: null } }])
      expect(typesAheadAtPress('kept', list(over))).toBe(true);
  });

  it('[CMD-28] one a question, a dialog, a menu or a drag kept stays theirs', () => {
    expect(typesAheadAtPress('kept', list({ ask: { tasks: 2 } }))).toBe(false); // a question
    expect(
      typesAheadAtPress(
        'kept',
        list({ sync: { dialog: { page: 'choose' }, addDevice: null, removeAsk: false, relay: null } }),
      ),
    ).toBe(false); // a dialog
    expect(typesAheadAtPress('kept', list())).toBe(false); // a right-click menu: no overlay of the list's
    expect(typesAheadAtPress('kept', list({ entry: { parent: null }, drag: { ids: ['a'] } }))).toBe(false); // a drag, even over the entry row
    expect(typesAheadAtPress('none', list({ drag: { ids: ['a'] } }))).toBe(false);
  });
});
