// ui's presentation logic, without its components (ADR 112): what code that runs in Vitest takes from
// ui (the app's state, `store.ts`). No `.vue` file is reachable from here; `../index.ts` re-exports it
// beside the components. It lists only what the app imports (ADR 116): code inside ui imports the
// module itself, and knip (`includeEntryExports`) counts a name here that nothing uses.
export { CALLOUT_OFFSET, draggedSubtree, GHOST_OFFSET, listDropAt, type ListDrop } from './drag';
export { sidebarMark, sidebarSpotAt, type DrawnPart } from './sidebar-drag';
export { useDragPointer } from './drag-pointer';
export type { Box } from './edge-scroll';
export { changeRow, groupOption, groupingOfOption, groupOptions, type RuleRow } from './editor';
export { builtinPropertyRows, typedValueItems } from './fields';
export {
  filterText,
  formatAgo,
  formatDeletedAt,
  formatHeaderDate,
  formatPaneDate,
  formatDayDateTime,
  formatStatusTime,
  formatTimeOfDay,
  paneDate,
  previewChipLine,
  propertyDatePaneValue,
  propertyPaneValue,
  rowChips,
  viewSummary,
  type PaneDate,
} from './format';
export { homeZoneChoices } from './time-zones';
export { VIEW_ICON_PICKER, VIEW_ICONS, viewIcon, viewIconItems, type IconName, type ViewTone } from './icons';
export {
  DANGER_OF,
  glyphsAfter,
  helpKeysFor,
  KEY_GLYPHS,
  KEY_NOTATION,
  KEY_OF,
  keyOfFor,
  RUN_COMMAND,
  TITLE_OF,
  type ControlRun,
} from './key-hints';
export {
  bindKeys,
  createKeyScopes,
  holdScope,
  holdWhileShown,
  isTextField,
  keepsKeys,
  KEY_SCOPES,
  keyString,
  registryKeys,
  typedCharacter,
  type KeyLayer,
} from './keymap';
export { extendRange, followRows, listCursor, moveCursor, reconcile, tintedKeys } from './list-cursor';
export { menuItemFor, type MenuItem } from './menu';
export type { PickerItem, PickValue } from './picker';
export { browserCamera } from './qr-scan';
export { rowOwn, type GroupValuer, type RepeatPreviewer, type RowOwn } from './quick-entry';
export { entryAnchorIn, entryGroupAt, entryGroupOf, inGroupOf, reopenedGroup, taskGroupIn } from './entry-group';
export {
  buildRows,
  groupRowsOf,
  groupOfKey,
  inTaskList,
  isHeading,
  isTimed,
  rowKey,
  shownAncestors,
  taskOfKey,
  taskShown,
  type ListRow,
  type RowData,
} from './rows';
export type {
  EditableProperty,
  HelpPageKey,
  HelpPhoneScreen,
  PropertyUsageInfo,
  SettingsPhoneScreen,
  SettingsSection,
  SettingsView,
  SettingsViewGroup,
  SyncPage,
  AddDevicePage,
  TypePreview,
} from './screens';
export {
  helpScreensUnder,
  helpScreenUnder,
  HELP_SUBPAGES,
  offeredHelpPages,
  settingsScreensUnder,
  settingsScreenUnder,
  shownHelpPage,
} from './screens';
export { aboutRows, linkAddress } from './about';
export type { HelpSubpage } from './about';
export { tagPickerItems } from './tags';
export type { DeviceValue } from './device-value';
export { browserTextSizeHost, startTextSize } from './text-size';
export {
  followShown,
  keyboardInset,
  keyboardShown,
  SHOWN_PADDING,
  shownPadding,
  shownTop,
  type Listened,
  type ShownPadding,
} from './keyboard-inset';
export { browserThemeHost, startTheme, THEME_CHOICES, type ThemePreference } from './theme';
export { afterPaint, windowPainted } from './painted';
export { createMinute, MINUTE } from './minute';
export { rowsMoved } from './rows-moved';
export {
  BUSY_AFTER_MS,
  BUSY_LONG_MS,
  CLICK_GUARD_MS,
  CLICK_GUARD_CAP_MS,
  CLICK_GUARD_KEEP_MS,
  inputNow,
  COMPLETE_LINGER_MS,
  DOWNLOAD_URL_MS,
  ERASE_RETRY_MS,
  ERASE_WAIT_MS,
  RELOAD_WRITES_POLL_MS,
  RELOAD_WRITES_WAIT_MS,
  LINGER_MS,
  MADE_MARK_MS,
  PAUSE_TICK_MS,
  TRACE_COLLECT_MS,
  TRACE_DEVICE_WAIT_MS,
  TRACE_EVERY_MS,
  WAKE_ALIVE_MS,
  TRACE_MAX_MS,
  TRACE_SETTLED_MS,
  TYPE_AHEAD_WAIT_MS,
  PREVIEW_DEBOUNCE_MS,
  timerNow,
  UPDATE_CHECK_MS,
  MAC_UPDATE_CHECK_MS,
  whileShown,
  windowEvery,
  windowTimers,
  windowWait,
  type ShownLife,
  type Timers,
} from './timing';
export { createToasts, type ToastState } from './toast';
export { provideToastHost } from './toast-host';
export {
  canSave,
  changedFields,
  createViewEditor,
  draftAsView,
  draftOf,
  previewRows,
  toViewInput,
  type EditorTab,
  type PreviewRow,
  type RuleCheck,
  type ViewDraft,
  type ViewEditorSession,
} from './view-editor';
export { saveOpenDrafts, useDraft } from './draft';
export { shareTyped, typedIn } from './typed';
export { besideGroup, firstOfGroup, foldedGroupAbove } from './group-cursor';
