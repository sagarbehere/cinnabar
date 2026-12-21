// The icons the app draws, by name. `Icon.vue` maps each name to its drawing; its map is held to this
// list by its type, so a name here has a drawing and a drawing has a name.
export type IconName =
  | 'inbox'
  | 'star'
  | 'calendar'
  | 'week'
  | 'layers'
  | 'archive'
  | 'check'
  | 'search'
  | 'plus'
  | 'filter'
  | 'options'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'flag'
  | 'tick'
  | 'more'
  | 'bot'
  | 'close'
  | 'enter'
  | 'project'
  | 'blocked'
  | 'grip'
  | 'settings'
  | 'trash'
  | 'chevron-up'
  | 'list'
  | 'list-filter'
  | 'help'
  | 'sync'
  | 'devices'
  | 'warning'
  | 'info'
  | 'notes'
  | 'repeat'
  | 'home'
  | 'briefcase'
  | 'money'
  | 'cart'
  | 'heart'
  | 'health'
  | 'book'
  | 'school'
  | 'plane'
  | 'car'
  | 'phone'
  | 'mail'
  | 'people'
  | 'person'
  | 'gift'
  | 'music'
  | 'camera'
  | 'code'
  | 'tools'
  | 'garden'
  | 'pet'
  | 'calendar-clock'
  | 'bookmark'
  | 'lightbulb'
  | 'fitness'
  | 'food'
  | 'goal';

/**
 * [UI-24] ADR 264 decision 2: the icon the sidebar draws for each screen it opens, which that screen's top draws beside
 * its title too (the phone's bar, the desktop's header).
 */
export const SCREEN_ICONS = { help: 'help', trash: 'trash', settings: 'settings' } as const satisfies Record<
  'help' | 'trash' | 'settings',
  IconName
>;

/**
 * [VIEW-15] The tones a view's glyph is drawn in: the built-in views' colours, and `mute` for every other
 * view (ADR 132, R-66). Each is a `.tone-…` class in `app.css`, held to this list by `design.test.ts`.
 */
export const VIEW_TONES = ['mute', 'acc', 'star', 'red', 'anytime', 'someday', 'logbook'] as const;
export type ViewTone = (typeof VIEW_TONES)[number];

/**
 * [VIEW-01] ADR 228: the icons a view may have, in the picker's order, each with the name the picker shows and narrows by:
 * the built-in views' and *Pin as view*'s first, then the everyday areas. A stored name not here is drawn as the filter
 * icon (`viewIcon`). Each is a Lucide outline icon in `Icon.vue`'s map (decision 7: one style), which its type and
 * `view-icons.test.ts` hold it to.
 */
export const VIEW_ICONS = [
  { name: 'inbox', label: 'Inbox' },
  { name: 'star', label: 'Star' },
  { name: 'calendar', label: 'Calendar' },
  { name: 'layers', label: 'Layers' },
  { name: 'archive', label: 'Archive' },
  { name: 'check', label: 'Done' },
  { name: 'list', label: 'List' },
  { name: 'project', label: 'Project' },
  { name: 'filter', label: 'Filter' },
  { name: 'flag', label: 'Flag' },
  { name: 'home', label: 'Home' },
  { name: 'briefcase', label: 'Work' },
  { name: 'money', label: 'Money' },
  { name: 'cart', label: 'Shopping' },
  { name: 'heart', label: 'Heart' },
  { name: 'health', label: 'Health' },
  { name: 'book', label: 'Book' },
  { name: 'school', label: 'School' },
  { name: 'plane', label: 'Travel' },
  { name: 'car', label: 'Car' },
  { name: 'phone', label: 'Phone' },
  { name: 'mail', label: 'Mail' },
  { name: 'people', label: 'People' },
  { name: 'person', label: 'Person' },
  { name: 'gift', label: 'Gift' },
  { name: 'music', label: 'Music' },
  { name: 'camera', label: 'Camera' },
  { name: 'code', label: 'Code' },
  { name: 'tools', label: 'Tools' },
  { name: 'garden', label: 'Garden' },
  { name: 'pet', label: 'Pet' },
  { name: 'calendar-clock', label: 'Appointments' },
  { name: 'bookmark', label: 'Bookmark' },
  { name: 'lightbulb', label: 'Ideas' },
  { name: 'fitness', label: 'Fitness' },
  { name: 'food', label: 'Food' },
  { name: 'goal', label: 'Goal' },
] as const satisfies readonly { name: IconName; label: string }[];

/** [VIEW-01] [UI-21] ADR 228: the icon list's title and its search box's placeholder, wherever it opens. */
export const VIEW_ICON_PICKER = { title: 'Change icon', placeholder: 'Icon' } as const;

/**
 * [VIEW-01] [UI-21] ADR 228: the icon list's rows, wherever it opens (*Change icon…*, the view editor's icon): each icon
 * drawn beside its name, `current` ticked (none for a name this build doesn't draw), each picking what `pick` makes of it.
 */
export function viewIconItems<V>(current: string | null, pick: (icon: IconName) => V) {
  return VIEW_ICONS.map((i) => ({
    pick: pick(i.name),
    label: i.label as string,
    icon: i.name as IconName,
    checked: i.name === current,
  }));
}

/** An icon's size: a step whose length is `tokens.css`'s `--icon-<step>`, so no component writes a pixel size. */
export const ICON_STEPS = ['xs', 's', 'm', 'l', 'xl'] as const;
export type IconStep = (typeof ICON_STEPS)[number];

/** [VIEW-01] The size the sidebar draws a view's icon at, and so the icon picker its rows' (ADR 228 decision 7). */
export const VIEW_ICON_SIZE: IconStep = 'm';

/** [VIEW-01] A view's icon from its stored name; a name this build doesn't draw (or none) shows the filter icon. */
export const viewIcon = (stored: string | null): IconName =>
  VIEW_ICONS.find((i) => i.name === stored)?.name ?? 'filter';
