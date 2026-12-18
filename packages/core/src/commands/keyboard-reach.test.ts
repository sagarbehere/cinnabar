import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './defaults';

// [CMD-06] Every action is reachable by keyboard alone (R-187: a unit test at the layer that owns the commands, beside
// the end-to-end one). A command has a key, or the palette lists it; a command that needs input the palette can't give
// ([CMD-31]) is run by the screen that asks for it, whose own keys reach it: each is named here with that screen.
const RUN_BY_A_SCREEN: Record<string, string> = {
  'task.setNotes': 'the detail pane’s notes field (Space opens the pane, Tab reaches the field)',
  'task.setFlag': 'the panes’ Inbox and Someday menus; the palette’s "Inbox: yes / no / as parent" commands',
  'task.setKind': 'the panes’ Kind rows; by keyboard, `B` (`task.toggleKind`, [CMD-63])',
  'view.save': 'the view editor (⌘Enter)',
  'task.dropOnTask': 'dragging; by keyboard, Move to… (M), indent and outdent, ⌥↑ ⌥↓',
  'task.dropOnGroup':
    'dragging onto a group heading; by keyboard, P (or the property’s picker) sets the value (ADR 212)',
  'view.dropInSidebar':
    'dragging in the sidebar ([UI-115]); by keyboard, Move view up / down and Move view to sidebar group… (the palette, Settings → Views’ ⌥↑ ⌥↓)',
  'group.dropInSidebar':
    'dragging a heading in the sidebar ([UI-115]); by keyboard, Move sidebar group up / down (the palette, Settings → Views’ ⌥↑ ⌥↓)',
  'tag.rename': 'Settings → Tags',
  'tag.delete': 'Settings → Tags',
  'settings.setInherited': 'Settings → Properties, "Inherited by subtasks"',
  'settings.setBuiltinChip': 'Settings → Properties, a built-in row’s "chip" (ADR 190)',
  'property.setP': 'Settings → Properties, "Set with P"',
  'settings.setWeekStart': 'Settings → General',
  'settings.setTimeFormat': 'Settings → General',
  'settings.setWorkday': 'Settings → General (a button per day, Tab and Space)',
  'settings.setMorningTime': 'Settings → Notifications',
  'settings.notifyOn': 'Settings → Notifications',
  'settings.notifyOff': 'Settings → Notifications',
  'settings.morningSummaryOn': 'Settings → Notifications',
  'settings.morningSummaryOff': 'Settings → Notifications',
  'settings.macUpdatesOn': 'Settings → General (the Mac app)',
  'settings.macUpdatesOff': 'Settings → General (the Mac app)',
  'settings.notifySettings': 'Settings → Notifications',
  'settings.detailedTimingOn': 'Help → Diagnostics (iOS, [UI-116])',
  'settings.detailedTimingOff': 'Help → Diagnostics (iOS, [UI-116])',
  'help.clearDiagnostics': 'Help → Diagnostics: its button, and ⌘⌫ in DIAGNOSTICS_KEYS ([UI-116])',
  'help.licence': 'Help → About, its row (Tab and Enter; [UI-117])',
  'help.openSource': 'Help → About, its row (Tab and Enter; [UI-117])',
  'help.source': 'Help → About, its row where `project-links.json` has the link ([UI-117])',
  'help.support': 'Help → About, its row where `project-links.json` has the link ([UI-117])',
  'help.website': 'Help → About, its row where `project-links.json` has the link ([UI-117])',
  'sync.start': 'the sync dialog (Set up sync…, in the palette)',
  'sync.join': 'the sync dialog (Set up sync…, in the palette)',
  'data.import': 'Settings → Data',
  'property.create': 'Settings → Properties, "New property"',
  'property.update': 'Settings → Properties',
  'property.rename': 'Settings → Properties',
  'property.changeType': 'Settings → Properties',
  'property.delete': 'Settings → Properties',
  'task.undoCompletion':
    'a held row’s checkbox ([CMD-61]); ADR 204 decision 11’s stated exception: by keyboard, ⌘Z takes back the latest step only',
};

describe('[CMD-06] every command is reachable by keyboard', () => {
  it('[CMD-06] each has a key or a place in the palette, or is run by a screen named here; none is named that needn’t be', () => {
    const all = createDefaultRegistry().all();
    const keyless = all.filter((c) => !c.keys?.length && c.palette === false).map((c) => c.id as string);
    expect(
      keyless.filter((id) => !(id in RUN_BY_A_SCREEN)),
      'no key, not in the palette, and no screen named',
    ).toEqual([]);
    expect(
      Object.keys(RUN_BY_A_SCREEN).filter((id) => !keyless.includes(id)),
      'named, but it has a key or the palette lists it (or it is gone)',
    ).toEqual([]);
  });
});
