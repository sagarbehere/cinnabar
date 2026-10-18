// [UI-50] [UI-57] [CMD-01] A right-click menu's item: a command by id, its words and key from the
// registry, built by the store (R-26); `ContextMenu.vue` draws it.

import type { BareCommandId } from '@cinnabar/core';

export interface MenuItem {
  /** The command it runs, with no arguments (ADR 138). */
  id: BareCommandId;
  label: string;
  /** Its key as shown ([UI-61]), when it has one. */
  keys?: string | undefined;
  /** A separator before it. */
  separator?: boolean | undefined;
}
