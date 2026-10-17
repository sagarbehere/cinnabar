// How a view looks in the sidebar and the header (R-12): its icon is the view's own (`view.icon`), and a
// built-in view's tone, fill and whether the sidebar shows its count are presentation, kept here by key.
import type { IconName, ViewTone } from '@cinnabar/ui/logic';

/** The icons a stored view may name: the built-in views' and "Pin as view"'s `project` ([VIEW-05]). */
const VIEW_ICONS: readonly IconName[] = ['inbox', 'star', 'calendar', 'layers', 'archive', 'check', 'list', 'project', 'filter'];

/** A view's icon from its stored name; a name the app doesn't draw (or none) shows the filter icon. */
export const viewIcon = (stored: string | null): IconName => VIEW_ICONS.find((i) => i === stored) ?? 'filter';

/** A built-in view's look, by its key ([VIEW-01]); `counted`: the sidebar shows its count ([VIEW-15]). */
export const BUILTIN_STYLE: Readonly<Record<string, { tone: ViewTone; filled?: boolean; counted: boolean }>> = {
  inbox: { tone: 'acc', counted: true },
  today: { tone: 'star', filled: true, counted: true },
  upcoming: { tone: 'red', counted: false },
  anytime: { tone: 'anytime', counted: false },
  someday: { tone: 'someday', counted: false },
  logbook: { tone: 'logbook', counted: false },
  all: { tone: 'mute', counted: false }, // [VIEW-15]
};
