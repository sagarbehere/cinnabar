import { describe, expect, it } from 'vitest';
import { closeInnermost, keyTurn, typesAheadAtPress, type EscState, type KeyTurnState } from './escape';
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

  it('[CMD-28] [CMD-47] a key pressed before the quick filter opened is no shortcut; Esc still acts', () => {
    const s = list({ quick: { focus: 1 } });
    expect(keyTurn(s, () => undefined, { keys: 'D', afterDropped: false, quickAtPress: 0, quickNow: 1 })).toBe('drop');
    expect(keyTurn(s, () => undefined, { keys: 'Escape', afterDropped: false, quickAtPress: 0, quickNow: 1 })).toBe(
      'run',
    );
  });

  it('[CMD-28] B-95 (review F1–F3 of c045c61): a key pressed in a field is the field’s at its turn, never a shortcut; behind typed characters a picker’s ↓ and the entry row’s ⇧Enter act there', () => {
    const quick = list({ quick: { focus: 1 } }); // the quick filter: no overlay, its field has the focus
    const fromField = { fromField: { pressedIn: undefined }, afterDropped: false, quickAtPress: 1, quickNow: 1 };
    expect(keyTurn(quick, () => undefined, { keys: 'x', text: 'x', ...fromField })).toEqual({ type: 'x' });
    expect(keyTurn(quick, () => undefined, { keys: 'Backspace', ...fromField })).toEqual({ press: 'Backspace' });
    expect(keyTurn(quick, () => undefined, { keys: 'Tab', ...fromField })).toBe('drop');
    expect(keyTurn(quick, () => undefined, { keys: 'Escape', ...fromField })).toBe('run'); // Esc still closes what is innermost
    const picker = list({ picker: { kind: 'palette' } as KeyTurnState['picker'] });
    const behind = { afterTyped: true, afterDropped: false, quickAtPress: 0, quickNow: 0 };
    expect(keyTurn(picker, () => undefined, { keys: 'ArrowDown', ...behind })).toEqual({ press: 'ArrowDown' });
    expect(
      keyTurn(picker, () => undefined, { keys: 'ArrowDown', afterDropped: false, quickAtPress: 0, quickNow: 0 }),
    ).toBe('drop'); // none typed before it
    expect(keyTurn(list({ entry: { parent: null } }), () => undefined, { keys: 'Shift+Enter', ...behind })).toEqual({
      press: 'Shift+Enter',
    });
    // D101 (R-350): behind a key the burst dropped (a Tab, a ←), Enter and ⇧Enter choose nothing the person didn't see; ⌫ still acts
    const afterDrop = { ...behind, afterDropped: true };
    for (const keys of ['Enter', 'Shift+Enter'])
      expect(
        keyTurn(picker, () => undefined, { keys, ...afterDrop }),
        keys,
      ).toBe('drop');
    expect(keyTurn(picker, () => undefined, { keys: 'Backspace', ...afterDrop })).toEqual({ press: 'Backspace' });
    expect(keyTurn(quick, () => undefined, { keys: 'Enter', ...fromField, afterDropped: true })).toBe('drop');
  });

  it('[CMD-28] B-192: a key pressed in a picker’s field that a key before it closed acts on what is open at its turn; while the field is open it is still the field’s', () => {
    const palette = list({ picker: { kind: 'palette' } as KeyTurnState['picker'] });
    const pressedIn = typingOverlay(palette); // as at the press: the palette had opened at ⌘K's turn
    const undo = { keys: 'Mod+Z', fromField: { pressedIn }, afterDropped: false, quickAtPress: 0, quickNow: 0 };
    expect(keyTurn(palette, () => undefined, undo)).toBe('drop'); // the palette still open: no shortcut
    expect(keyTurn(list(), () => undefined, undo)).toBe('run'); // an Esc before it closed the palette: ⌘Z undoes
    expect(keyTurn(list(), () => undefined, { ...undo, keys: 'x', text: 'x' })).toBe('run'); // as had the field closed at once
    const quick = list({ quick: { focus: 1 } }); // a field no overlay holds stays the field's (B-95)
    expect(keyTurn(quick, () => undefined, { ...undo, fromField: { pressedIn: undefined } })).toBe('drop');
  });

  it('[CMD-28] a key pressed while the filter was open, queued behind its close and a reopening F, is no shortcut either', () => {
    // The component's own focus key restarts at 1 when the filter reopens; the count of requests doesn't.
    expect(
      keyTurn(list({ quick: { focus: 1 } }), () => undefined, {
        keys: 'D',
        afterDropped: false,
        quickAtPress: 1,
        quickNow: 2,
      }),
    ).toBe('drop');
  });

  it('[CMD-28] a key pressed while the filter was open, after its field took the focus, runs: the list is in use', () => {
    expect(
      keyTurn(list({ quick: { focus: 2 } }), () => undefined, {
        keys: 'X',
        afterDropped: false,
        quickAtPress: 2,
        quickNow: 2,
      }),
    ).toBe('run');
    expect(keyTurn(list(), () => undefined, { keys: 'X', afterDropped: false, quickAtPress: 0, quickNow: 3 })).toBe(
      'run',
    ); // closed since
  });

  it('[CMD-28] B-58: a character pressed before the quick filter, the entry row or a picker opened goes into it; Enter, an arrow and Esc don’t', () => {
    expect(
      keyTurn(list({ quick: { focus: 1 } }), () => undefined, {
        keys: 'Shift+B',
        text: 'B',
        afterDropped: false,
        quickAtPress: 0,
        quickNow: 1,
      }),
    ).toEqual({ type: 'B' });
    expect(
      keyTurn(list({ entry: { parent: null } }), () => undefined, {
        keys: 'N',
        text: 'n',
        afterDropped: false,
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toEqual({ type: 'n' });
    expect(
      keyTurn(list({ picker: { kind: 'tags' } }), () => undefined, {
        keys: 'Space',
        text: ' ',
        afterDropped: false,
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toEqual({ type: ' ' });
    for (const keys of ['Enter', 'ArrowDown'])
      expect(
        keyTurn(list({ entry: { parent: null } }), () => undefined, {
          keys,
          afterDropped: false,
          quickAtPress: 0,
          quickNow: 0,
        }),
      ).toBe('drop');
    expect(
      keyTurn(list({ quick: { focus: 1 } }), () => undefined, {
        keys: 'Escape',
        afterDropped: false,
        quickAtPress: 0,
        quickNow: 1,
      }),
    ).toBe('run');
  });

  it('[CMD-28] B-58: a character for a question is dropped (a letter can be its answer); with nothing open it runs, as a shortcut or as nothing', () => {
    expect(
      keyTurn(list({ ask: { tasks: 2 } }), () => undefined, {
        keys: 'O',
        text: 'o',
        afterDropped: false,
        quickAtPress: 0,
        quickNow: 0,
      }),
    ).toBe('drop');
    expect(
      keyTurn(list(), () => undefined, { keys: 'B', text: 'b', afterDropped: false, quickAtPress: 0, quickNow: 0 }),
    ).toBe('run');
  });

  it('[CMD-28] a key pressed before a picker opened is dropped; an Esc closes the picker', () => {
    const s = list({ picker: { kind: 'tags' } });
    expect(keyTurn(s, () => undefined, { keys: 'D', afterDropped: false, quickAtPress: 0, quickNow: 0 })).toBe('drop');
    expect(s.picker).not.toBeNull();
    expect(keyTurn(s, () => undefined, { keys: 'Escape', afterDropped: false, quickAtPress: 0, quickNow: 0 })).toBe(
      'closed',
    ); // it acted: no key the burst dropped, so an Enter behind it in the burst still acts
    expect(s.picker).toBeNull();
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
