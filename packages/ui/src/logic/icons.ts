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
  | 'repeat';

/**
 * [VIEW-15] The tones a view's glyph is drawn in: the built-in views' colours, and `mute` for every other
 * view (ADR 132, R-66). Each is a `.tone-…` class in `app.css`, held to this list by `design.test.ts`.
 */
export const VIEW_TONES = ['mute', 'acc', 'star', 'red', 'anytime', 'someday', 'logbook'] as const;
export type ViewTone = (typeof VIEW_TONES)[number];
