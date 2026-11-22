// [UI-50] [UI-57] [CMD-01] A right-click menu's item: a command by id, its words and key from the
// registry (`menuItemFor`), built by the store (R-26); `ContextMenu.vue` draws it.

import type { BareCommandId } from '@cinnabar/core';

export interface MenuItem {
  /** The command it runs, with no arguments (ADR 138). */
  id: BareCommandId;
  label: string;
  /** Its key as shown ([UI-61]), when it has one. */
  keys?: string | undefined;
  /** A separator before it. */
  separator?: boolean | undefined;
  /** Shown, but not runnable now (ADR 218: *Move … up* at the top of its list). */
  disabled?: boolean | undefined;
}

/** [UI-50] [UI-57] [UI-63] A menu's item for a command: its title (or `label`) and its key as shown, from the registry. */
export function menuItemFor(
  id: BareCommandId,
  registry: { titleOf: (id: string) => string; keyOf: (id: string) => string | undefined },
  label?: string,
  separator = false,
): MenuItem {
  const keys = registry.keyOf(id);
  return { id, label: label ?? registry.titleOf(id), ...(keys ? { keys } : {}), ...(separator ? { separator } : {}) };
}
