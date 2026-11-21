// [CMD-51] ADR 102 decision 3: which registry commands a screen's keys reach. ADR 064's `screen` is
// the one rule for every screen: the list takes every command; the Trash, Help and Settings those that
// act where they are run (`stays`) or go elsewhere (`goes`); the view editor only `goes` ones, which
// ask first when its draft has changes ([UI-67]). Esc acts on the innermost thing everywhere ([CMD-28]).
import { ESCAPE, type AnyCommand, type CommandContext, type CommandRegistry } from '@cinnabar/core';

/** What the main area shows: the task list, or a screen in its place. */
export type Screen = 'list' | 'settings' | 'editor' | 'help' | 'trash';

/**
 * [UI-83] What is shown for what keys and commands act on: a screen in the list's place, the list, or on the phone
 * the views screen over a list not shown (`shownScreen`, R-253). There the list's selection is no target and keys are
 * judged by what runs now, so a key nothing takes is the page's.
 */
export type Shown = Screen | 'views';

/** [UI-67] What runs after the view editor's "Discard": where the person asked to go. */
export type LeaveTo = () => Promise<void> | void;

export function screenTakes(screen: Shown, keys: string): (command: Pick<AnyCommand, 'screen'>) => boolean {
  if (keys === ESCAPE || screen === 'list' || screen === 'views') return () => true; // the views screen: what its conditions allow (no list there)
  if (screen === 'editor') return (c) => c.screen === 'goes';
  return (c) => c.screen !== undefined;
}

/**
 * Whether a key is judged at its press only by the commands its screen takes, its conditions left to
 * its turn: on the task list and the Trash, keys before it change what it acts on (a queued ↓ selects
 * the row a Space opens). Elsewhere nothing a key does depends on keys still queued, so a key no
 * command takes there now is left to the page (arrows scroll Help).
 */
export const judgedAtTurn = (screen: Shown): boolean => screen === 'list' || screen === 'trash';

/** Who runs something: a key, the palette, a sidebar view, a control (the open screen's own, or the sidebar's), or the OS (a reminder's click, R-441). */
export type RunBy = 'key' | 'palette' | 'sidebar' | 'control' | 'outside';

/**
 * [CMD-51] Whether a screen in the list's place goes before running `command` (none: opening a view or a
 * task): not for one that stays where it is run; Settings' own panels run theirs in place, so Settings
 * goes only for a key or the palette. The view editor is never closed here: `leaveEditor` asks first.
 */
export function listFirst(screen: Screen, command: Pick<AnyCommand, 'screen'> | undefined, by: RunBy): boolean {
  if (screen === 'list' || screen === 'editor' || command?.screen === 'stays') return false;
  return screen !== 'settings' || by !== 'control';
}

/** [CMD-51] Whether a key pressed now is the screen's: as `judgedAtTurn` says, by kind or by what runs now (`ctx`). */
export function takesKeyOn(
  registry: Pick<CommandRegistry, 'isBound' | 'commandForKeys'>,
  screen: Shown,
  keys: string,
  ctx: () => CommandContext,
): boolean {
  const takes = screenTakes(screen, keys);
  return judgedAtTurn(screen)
    ? registry.isBound(keys, takes)
    : registry.commandForKeys(keys, ctx(), takes) !== undefined;
}
