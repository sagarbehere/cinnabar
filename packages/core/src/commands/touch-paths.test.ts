import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './defaults';
import { touchFirst, type CommandContext } from './registry';
import { commandContext, createTestCore } from '../testing';

// [UI-89] ADR 173 decision 8: every command has a touch path on the phone. A command in the palette has one (Quick
// find, on the views screen, runs the palette: [UI-83]); every other command is in one of the two lists below, with
// where a finger reaches it, or why it isn't on the phone. What this checks is the lists, not the controls: the
// registry can't see a component, so a phone screen isn't done until its `@phone` test presses each control listed for
// it (ADR 173 decision 8, ADR 174).

/** Run by a control or a menu on the phone: the screen and control. */
const ON_A_PHONE_CONTROL: Record<string, string> = {
  'detail.close': "Back on the task's screen (‹, the edge swipe), which closes in Esc's order ([UI-84], [UI-87])",
  'tree.expand': "a row's chevron ([UI-07])",
  'tree.collapse': "a row's chevron ([UI-07])",
  'task.setNotes': "the task's screen: its notes ([UI-84])",
  'task.setFlag': "the task's screen: the Inbox and Someday menus ([UI-84])",
  'task.setKind': "the task's screen: the Kind row ([UI-123])",
  'view.save': "the view editor's Save ([UI-87])",
  'tag.rename': 'Settings → Tags, its panel ([UI-87], [UI-65])',
  'tag.delete': 'Settings → Tags, its panel ([UI-87], [UI-65])',
  'settings.setInherited': 'Settings, its section ([UI-87])',
  'settings.setBuiltinChip': 'Settings, its section ([UI-87])',
  'settings.setWeekStart': 'Settings → General ([UI-87])',
  'settings.setTimeFormat': 'Settings → General ([UI-87])',
  'settings.setWorkday': 'Settings → General ([UI-87])',
  'settings.setMorningTime': 'Settings → Notifications ([UI-87])',
  'settings.notifyOn': 'Settings → Notifications ([UI-87])',
  'settings.notifyOff': 'Settings → Notifications ([UI-87])',
  'settings.morningSummaryOn': 'Settings → Notifications ([UI-87])',
  'settings.morningSummaryOff': 'Settings → Notifications ([UI-87])',
  'settings.detailedTimingOn': 'Help → Diagnostics’ Detailed timing switch ([UI-116])',
  'settings.detailedTimingOff': 'Help → Diagnostics’ Detailed timing switch ([UI-116])',
  'help.clearDiagnostics': 'Help → Diagnostics’ Clear button ([UI-116])',
  'help.licence': 'Help → About’s Licence row ([UI-117])',
  'help.openSource': 'Help → About’s All open-source licenses row ([UI-117])',
  'help.source': 'Help → About’s Source code row ([UI-117])',
  'help.support': 'Help → About’s Support row ([UI-117])',
  'help.website': 'Help → About’s Website row ([UI-117])',
  'settings.notifySettings': 'Settings → Notifications ([UI-87])',
  'property.setP': 'Settings → Properties, its panel ([UI-87], [PROP-19])',
  'property.create': 'Settings → Properties: New property ([UI-87], [PROP-19])',
  'property.update': 'Settings → Properties, its panel ([UI-87], [PROP-19])',
  'property.rename': 'Settings → Properties, its panel ([UI-87], [PROP-19])',
  'property.changeType': 'Settings → Properties, its panel ([UI-87], [PROP-19])',
  'property.delete': 'Settings → Properties, its panel ([UI-87], [PROP-19])',
  'sync.start': "Settings → Sync: Set up sync's sheet ([UI-77], [UI-88])",
  'sync.join': "Settings → Sync: Join's sheet ([UI-23], [UI-88])",
  'data.import': 'Settings → Data: Import ([UI-87])',
  'task.undoCompletion': "a held row's checkbox, in the selection mode too ([CMD-61])",
};

/** Not on the phone, and why. */
const NOT_ON_THE_PHONE: Record<string, string> = {
  'settings.macUpdatesOn': 'the Mac app alone: the iPhone updates through the App Store ([UI-81])',
  'settings.macUpdatesOff': 'the Mac app alone: the iPhone updates through the App Store ([UI-81])',
  'selection.down': "a key: the keyboard cursor's move ([UI-31])",
  'selection.up': "a key: the keyboard cursor's move ([UI-31])",
  'selection.extendDown':
    'a key: the selection mode is the way to several on the phone and under a finger ([UI-85], D96)',
  'selection.extendUp':
    'a key: the selection mode is the way to several on the phone and under a finger ([UI-85], D96)',
  'view.jump.1': 'a key (Mod+1); a tap on the views screen opens a view ([UI-83])',
  'view.jump.2': 'a key (Mod+2); a tap on the views screen opens a view ([UI-83])',
  'view.jump.3': 'a key (Mod+3); a tap on the views screen opens a view ([UI-83])',
  'view.jump.4': 'a key (Mod+4); a tap on the views screen opens a view ([UI-83])',
  'view.jump.5': 'a key (Mod+5); a tap on the views screen opens a view ([UI-83])',
  'view.jump.6': 'a key (Mod+6); a tap on the views screen opens a view ([UI-83])',
  'view.jump.7': 'a key (Mod+7); a tap on the views screen opens a view ([UI-83])',
  'view.jump.8': 'a key (Mod+8); a tap on the views screen opens a view ([UI-83])',
  'view.jump.9': 'a key (Mod+9); a tap on the views screen opens a view ([UI-83])',
  'task.dropOnGroup': "the drag's own, a finger's too: a row held lifts, then drops on a group heading (ADR 212)",
  'view.dropInSidebar':
    "a computer's drag in the sidebar ([UI-115]); on the phone, the view's long-press menu and Settings → Views move it ([UI-57], [UI-58])",
  'group.dropInSidebar':
    "a computer's drag of a heading ([UI-115]); on the phone, the heading's long-press menu and Settings → Views move it ([UI-114], [UI-58])",
  'task.dropOnTask':
    "the drag's own, a finger's too: a row held lifts, then drags ([UI-26], ADR 191); its results are also the row menu's commands",
};

const outOfPalette = () =>
  createDefaultRegistry()
    .all()
    .filter((c) => c.palette === false)
    .map((c) => c.id);

describe('a touch path for every command on the phone', () => {
  it('[UI-89] the palette, which reaches every command in it, has a command for Quick find to run', () => {
    const palette = createDefaultRegistry()
      .all()
      .find((c) => c.id === 'palette.open');
    expect(palette).toBeDefined();
    expect(palette?.palette).not.toBe(false); // in the palette's own list too
  });

  it('[UI-89] every command out of the palette is on a list: a phone control named for it, or a reason it isn’t on the phone', () => {
    const unlisted = outOfPalette().filter((id) => !(id in ON_A_PHONE_CONTROL) && !(id in NOT_ON_THE_PHONE));
    expect(unlisted).toEqual([]);
  });

  it('[UI-89] the lists name only commands out of the palette, each once, each with its reason', () => {
    const out = new Set<string>(outOfPalette());
    const listed = [...Object.keys(ON_A_PHONE_CONTROL), ...Object.keys(NOT_ON_THE_PHONE)];
    expect(listed.filter((id) => !out.has(id))).toEqual([]); // gone, or in the palette now
    expect(Object.keys(ON_A_PHONE_CONTROL).filter((id) => id in NOT_ON_THE_PHONE)).toEqual([]);
    expect(
      [...Object.values(ON_A_PHONE_CONTROL), ...Object.values(NOT_ON_THE_PHONE)].filter((why) => !why.trim()),
    ).toEqual([]);
  });

  it('[UI-85] [UI-89] R-316, D96: the way to several tasks is offered on the phone and under a finger in the desktop’s arrangement (an iPad), not with a mouse', () => {
    const registry = createDefaultRegistry();
    const core = createTestCore();
    const offers = (over: Partial<CommandContext>) =>
      registry
        .available(commandContext(core, { listShown: true, ...over }).ctx)
        .some((c) => c.id === 'selection.start');
    expect([offers({ phone: true }), offers({ finger: true }), offers({})]).toEqual([true, true, false]);
    expect([
      touchFirst({ phone: true }),
      touchFirst({ finger: true }),
      touchFirst({ phone: false, finger: false }),
    ]).toEqual([true, true, false]);
  });

  it('[UI-86] the keyboard shortcuts aren’t offered in the phone’s arrangement, which no keyboard comes with; an iPad (a finger in the desktop’s) keeps them', () => {
    const registry = createDefaultRegistry();
    const core = createTestCore();
    const offers = (over: Partial<CommandContext>) =>
      registry.available(commandContext(core, { listShown: true, ...over }).ctx).some((c) => c.id === 'help.shortcuts');
    expect([offers({ phone: true }), offers({ finger: true }), offers({})]).toEqual([false, true, true]);
  });
});
