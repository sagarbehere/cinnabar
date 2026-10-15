// The icons the app draws, by name. `Icon.vue` maps each name to its drawing; its map is held to this
// list by its type, so a name here has a drawing and a drawing has a name.
export type IconName =
  | 'inbox' | 'star' | 'calendar' | 'week' | 'layers' | 'archive' | 'check' | 'search' | 'plus' | 'filter'
  | 'options' | 'chevron-down' | 'chevron-left' | 'chevron-right' | 'flag' | 'tick' | 'more' | 'bot'
  | 'close' | 'enter' | 'project' | 'blocked' | 'grip' | 'settings' | 'trash' | 'chevron-up' | 'list'
  | 'list-filter' | 'help';
