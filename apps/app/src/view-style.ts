// How a view looks in the sidebar and the header: its icon is the view's own (`view.icon`, drawn by ui's `viewIcon`), and a
// built-in view's tone, fill and whether the sidebar shows its count are presentation, kept here by key.
import type { ViewTone } from '@cinnabar/ui/logic';

/** A built-in view's look, by its key ([VIEW-01]); whether the sidebar shows its count is the view's own ([VIEW-21], core's `showsCount`). */
export const BUILTIN_STYLE: Readonly<Record<string, { tone: ViewTone; filled?: boolean }>> = {
  inbox: { tone: 'acc' },
  today: { tone: 'star', filled: true },
  upcoming: { tone: 'red' },
  anytime: { tone: 'anytime' },
  someday: { tone: 'someday' },
  logbook: { tone: 'logbook' },
  all: { tone: 'mute' }, // [VIEW-15]
};
