// Domain: schema, mutations, hierarchy, ordering, drop rules, commands (no UI, no platform APIs).
// See docs/spec/. Storage is reached only through the StorageAdapter interface.
// Named, not `export *`: only what other workspaces import (ADR 117); knip counts an export nothing uses.
/* eslint max-lines: ["error", { "max": 445, "skipBlankLines": true, "skipComments": true }] -- the package's list of named exports (ADR 117), one line a name as the formatter writes a long list: splitting the barrel would only move the list. A limit at its formatted count (445: ADR 243's line-makers and repeat rule; a leaving task's kept place, `KeptPlace` and `keptPlaces`, its export now written a name a line), not a disable, so a line more fails and is judged again */
export type { ArgsFor, ArgsOf, ArgsThen, BareCommandId, CommandArgs, CommandId, CompleteAgain } from './commands/args';
export { asChanged, type Changed } from './changed'; // arch-exception(changed-brand): the package's export, which makes none
export { createDefaultRegistry } from './commands/defaults';
export { selectionInInbox } from './commands/flags';
export { repeatSelected } from './commands/repeat-selected';
export { bulkRepeatRow, repeatRow, repeatShown, UNREADABLE_REPEAT, type RepeatRow } from './repeat-shown';
export { repeatSubjectsOf, type RepeatSubject } from './series-state';
export { DEFAULT_WORKDAYS, REPEAT_MAX, type Weekdays } from './repeat-rule';
export { recurrenceText } from './recurrence';
export {
  anchorChoices,
  NTH_CHOICES,
  builderStart,
  builderTitle,
  controlsFor,
  phraseOfControls,
  repeatOfControls,
  repeatWarnings,
  type AnchorChoice,
  type RepeatControls,
  type RepeatWarning,
} from './repeat-builder';
export { CUSTOM_REPEAT, type PlanContext } from './repeat-plan';
export { currentRepeat, repeatLabel, repeatPreview, repeatSuggestions, repeatTitle, skipHint } from './repeat-choices';
export { drawnTimedAll, type DrawnRow } from './drawn';
export { JUMP_NUMBERS } from './commands/navigation';
export { DATE_FIELD_COMMANDS, moveToTargets } from './commands/tasks';
export {
  type AnswerLetter,
  type BoundId,
  CALENDAR_KEYS,
  TIME_BOX_KEYS,
  CHIP_KEYS,
  COMPLETION_KEYS,
  VALUE_BOX_KEYS,
  DEVICE_NAME_KEYS,
  DRAG_KEYS,
  ENTRY_ROW_KEYS,
  FIELD_TINT_KEYS,
  KEEP_TEXT_KEYS,
  matchKey,
  PICKER_KEYS,
  QUESTION_KEYS,
  QUICK_FILTER_KEYS,
  ROW_EDITOR_KEYS,
  type ScopedKey,
  type ScopedKeymap,
  SYNC_DIALOG_KEYS,
  DIAGNOSTICS_KEYS,
  SYNC_SETTINGS_KEYS,
  VIEW_SETTINGS_KEYS,
  ADD_DEVICE_KEYS,
  TEXT_SIZE_KEYS,
  REPEAT_BUILDER_KEYS,
  TEXT_BOX_KEYS,
  TO_FIELDS_KEYS,
  VIEW_EDITOR_KEYS,
} from './commands/keymaps';
export {
  type AnyCommand,
  type CommandContext,
  type CommandEvent,
  type WorkingText,
  CommandRegistry,
  commandTitle,
  offeredOf,
  shownOf,
  ESCAPE,
  formatKeys,
  keyName,
  type ThemePreference,
  type DeviceActions,
  type UiActions,
  touchFirst,
} from './commands/registry';
export { type ShortcutGroup, shortcutSheet } from './commands/shortcut-sheet';
export { THEME } from './commands/theme';
export { TEXT_SIZE, TEXT_SIZES } from './commands/text-size';
export {
  completeSubtasksQuestion,
  completeTasksTitle,
  completeVerb,
  deleteTasksTitle,
  selectedTasksText,
  type SubtasksQuestion,
} from './commands/task-words';
export { deleteTagTitle, tagUsageText } from './commands/tags';
export { trashCountText, trashSubtasksText } from './commands/trash';
export { discardChangesQuestion, needsRepairText } from './commands/view-words';
export { dropPreviewText, EXPORT_DONE, EXPORT_NOT_SAVED, groupDropText, toastFor } from './commands/toasts';
export { toastWordsFor } from './commands/toast-words';
export { type UndoEntry, UndoStack } from './commands/undo';
export {
  type Clock,
  clockJumped,
  clockOnDay,
  dayOf,
  deviceClock,
  filterTime,
  instantMs,
  minuteStart,
  nextMinuteStart,
  DEFAULT_TIME_FORMAT,
  formatInstantTime,
  formatTime,
  localIsoDate,
  systemClock,
  zonedClock,
  TIME_FORMATS,
  type TimeFormat,
} from './clock';
export { type CoreContext, CoreError } from './context';
export { createContext } from './wiring';
export { builtinViewId } from './ids';
export { maintenance, type MaintenanceReport, repairToast } from './maintenance';
export { taskFooterText, updatedByText } from './updated-by';
export {
  deviceLabel,
  isIos,
  isIosSafari,
  keyPlatform,
  platformName,
  type KeyPlatform,
  type PlatformName,
  followDeviceLabel,
  renameDevice,
} from './device';
export { connectionFor, readSync, relayProblem, setRelay, setSyncPaused, type SyncSetup } from './relay';
export { carryDeviceState, LAST_VIEW } from './local-state';
export {
  changedFold,
  foldOf,
  isFolded,
  foldKey,
  isGroupFolded,
  keepFold,
  readFolds,
  VIEW_FOLDS,
  type FoldChange,
  type FoldMode,
  type Folds,
  type ViewFold,
} from './folds';
export { keepTyping, takeKeptTyping, type KeptTyping } from './typing';
export { readLocal, updateLocal, writeLocal, type LocalValue } from './local-value';
export {
  clickData,
  clickOutcome,
  type ClickKind,
  NOTIFY,
  NOTIFY_WORDS,
  notifyState,
  notifySwitchOn,
  notifyWords,
  readClick,
  REMINDER_KEYS,
  REMINDER_NEXT,
  firstReminderNumber,
  reminderChanges,
  upcomingReminders,
  type NotifyPermission,
  type NotifyState,
  type Reminder,
  type ReminderPlan,
  type Scheduled,
} from './reminders';
export { MORNING_SUMMARY, morningSummaryOn } from './morning-summary';
export {
  UPDATE_READY,
  macDownloadPage,
  macLatestAddress,
  updateText,
  updateOutcome,
  type NewVersion,
  type UpdateOutcome,
  type UpdateState,
} from './updates';
export { askToKeepOnOpen, KEEP_TITLE, keepWords, takeAskToKeep, type KeepState, type KeepWords } from './keeping';
export { ERASE_BOX, ERASE_HELD, eraseOffersExport, eraseQuestion } from './erasing';
export {
  ADD_DEVICE_WARNING,
  addDeviceTypeText,
  heldTaskCount,
  accountSize,
  joinFields,
  JOIN_PASTE_NOTE,
  JOIN_PHRASE_PLACEHOLDER,
  joinPlan,
  joinReplacesText,
  joinText,
  JOIN_HINT,
  JOIN_TEXT_COPIED,
  PHRASE_COPIED,
  PHRASE_WARNING,
  readJoinText,
  SCAN_FAILED,
  SCAN_HINT,
  SCAN_UNAVAILABLE,
} from './account';
export {
  OWNER_ID_COPIED,
  OWNER_ID_NOTE,
  REMOVE_SYNC_QUESTION,
  SYNC_REMOVED,
  syncShown,
  syncTitle,
  type SyncShown,
  type SyncTone,
} from './sync-status';
export { ownTimeOf, ownTimeZoneElsewhere, shownDate, type ShownDate, type ShownField } from './shown-date';
export {
  isTimeAlone,
  parseDateInput,
  parseDateTimeInput,
  TIME_BOX_PROBLEM,
  timeBoxEdit,
  timeBoxPick,
  timeBoxZone,
  waitsForBox,
  withTimeBox,
  type DatePick,
  type TimeBoxEdit,
} from './dates';
export { exportData, exportFileName, type ExportFile } from './export';
export { importingText } from './commands/import'; // [EXP-10] the import dialog's words, for its story
export {
  displayOutline,
  drawnBranches,
  type HeldRows,
  type KeptPlace,
  keptPlaces,
  type Outline,
  type OutlineItem,
  withHeld,
} from './display';
export { FILTER_HELP, FILTER_HELP_NOTES, type HelpSection } from './filter-help';
export { plural, sentence } from './plural';
export { quotedTitle } from './title-text';
export { isLiveTask } from './query';
export {
  allProperties,
  decodedTasksOf,
  type DecodedTask,
  FLAGGED_KEY_TEXT,
  findProperty,
  findPropertyByKey,
  loadSchema,
  paletteTasks,
  type PropertyDef,
  queryTasks,
  type Schema,
  schemaAt,
} from './query';
export {
  NO_TITLE_TEXT,
  parseQuickEntry,
  type QuickEntry,
  type QuickField,
  quickFields,
  quickMarker,
  REPEAT_FIELD,
  type QuickSpan,
  type QuickValues,
} from './quick-entry';
export { type CompletionItem, completionItems, type ValueBox, valueBoxCompletion } from './completion';
export { previewRowEdit, type RowEdit } from './row-edit';
export {
  followParentText,
  holdsOwn,
  inheritedFrom,
  inheritedLists,
  ownValues,
  parentFlags,
  type OwnValues,
} from './own-values';
export { rowEditTakesRepeat } from './recurrence';
export { selectionSummary, type SelectionSummary } from './selection-summary';
export { dueState, isOverdue } from './overdue';
export {
  CREATING_HELP_EDITING,
  CREATING_HELP_ENTRY,
  CREATING_HELP_EXAMPLE,
  CREATING_HELP_INTRO,
  CREATING_HELP_VALUES,
  CREATING_HELP_VIEW,
} from './creating-help';
export { narrowed, quickFilterNote, readQuickFilter, tagFilter } from './quick-filter';
export { BANNER_TEXT, couldNotFinish, FATAL_RELOADS, FATAL_TEXT, type FatalProblem } from './problems';
export { clearedStorageText, readShellMark, shellMarkText, type ShellMark } from './cleared-storage';
export type { NativeOs } from './native-os';
export { stageLines, TRACE_FAST_MS, TRACE_HOPS, traceLines, type TraceHop, type TraceSample } from './trace-lines';
export {
  busyDetail,
  DETAILED_TIMING,
  diagnosticsHeader,
  readDeviceFacts,
  type DeviceFacts,
  planDetail,
  readWakeLog,
  shownDetail,
  SHOWN_ALWAYS_MS,
  SHOWN_PROBE_MS,
  TRACE_JOB_MS,
  syncAtBudget,
  WAKE_SYNC_BUDGET_MS,
  wakeOverAt,
  wakeSynced,
  syncStepDetail,
  secondsDetail,
  unsyncedDetail,
  failedDetail,
  startedDetail,
  WAKE_WORDS,
  type WakeEntry,
  type WakeStep,
} from './wake-log';
export { guardedDetail, latePaintDetail, type GuardCause, type GuardInput } from './guard-lines'; // [UI-113] [CMD-33] ADR 242's amendment
export {
  accountDetail,
  clickDetail,
  connectionStep,
  permissionDetail,
  errorLine,
  repairLines,
  START_SYNC_BUDGET_MS,
  startSyncLine,
  startTimesDetail,
  syncActionDetail,
  type SyncAction,
  type SyncDrop,
  readReloadMark,
  reloadedDetail,
  reloadMark,
  type ReloadReason,
  updateCheckDetail,
} from './session-lines'; // [UI-113] ADR 243
export { heldDetail, repeatHold, type Flushed } from './repeat-hold'; // [UI-113] ADR 243 decision 2
export type { CodeWords, LogDetail } from './log-detail'; // [UI-113] ADR 232 decision 7: its maker stays in core
export {
  STUCK_WAIT_MS,
  shortShowingWritten,
  stuckChecked,
  stuckDetail,
  stuckReloads,
  stuckWaiting,
  type StuckOutcome,
} from './stuck-database'; // [UI-113] ADR 233
export { diagnosticLines, wakeSummaryLines } from './wake-summary';
export { BUSY_TEXT, busyShown, type BusyState } from './busy';
export { groupBy } from './group-by';
export { optionInUseText, previewTypeChange, propertyUsage, type CodeSentence } from './properties';
export { NOTHING_LOADED, propertyForP } from './property-for-p';
export {
  DURATION_EXAMPLE,
  fieldValueText,
  formatValue,
  namesUnknownOption,
  notAnOption,
  notAValue,
  notAValueNote,
  parseValue,
} from './values';
export { tagChoices, tagUsage, type TagUsage, viewsMentioningTag } from './tags';
export { type DropPlacement } from './tasks';
export { listTrash, type TrashItem } from './trash';
export { dateEditValue, isDateEditValue } from './date-group';
export {
  BUILTIN_VIEWS,
  loadSidebarGroups,
  loadViews,
  NEW_VIEW,
  type View,
  type ViewInput,
  type ViewPatch,
  listNeedsRepair,
  viewNeedsRepair,
  viewProblems,
  builtinSeedOf,
  offersNewTask,
  seedNewAccount,
} from './views';
export { isDropTarget, matchingIds } from './into-view';
export { newTaskPlace, type NewTaskPlace } from './new-task-in-view';
export { groupDropOf, groupValueAfter, type EntryGroupValue } from './group-drop';
export { dropRuleSamples, viewRuleCheck, type ViewRuleCheck } from './rule-check';
export { viewShapeProblem } from './operations/views';
export { countsByDefault, savesRules, showsCount, viewAsStored, viewToOpen } from './views';
export { ordersByHand, sortingOf, type SortField, sortsSubtasks, timesFirst, type ViewSort } from './sorting';
export { branchNoticeText, branchStatusText, viewBranch } from './view-branch';
export { type BuiltinChip } from './builtin-chips';
export { chipChoices, chipDefaultNote, type ChipsMode, viewChips } from './view-chips';
export {
  type DropAction,
  dropPreview,
  type DropRule,
  ruleActionLabel,
  ruleActions,
  ruleFields,
  ruleProblem,
} from './drop-rules';
export { selectedCountText, taskCountText, viewCounts } from './view-counts';
export {
  commandGroup,
  jumpNumber,
  settingsLayout,
  SAVED_VIEWS,
  sidebarOrder,
  type ViewLayout,
  viewGroupOf,
  jumpRangeText,
  renamesGroup,
  type Arranged,
} from './sidebar-order';
export { sidebarDrop, type SidebarMove, type SidebarSpot } from './sidebar-drop';
export { type EntryPlace, entryPlacement } from './placement';
export { addedToText, type Destination, destinationsOf, destinationText } from './destinations';
export {
  type GroupBy,
  type GroupOrder,
  type GroupSchema,
  choiceProperty,
  fullGroupOrder,
  groupByWords,
  choiceGroupName,
  goneGroupingText,
  NO_VALUE_GROUP,
  groupingOf,
  groupOrderOf,
  groupsByProperty,
  groupLabel,
  groupPropertyOf,
  listGroupingOf,
} from './grouping';
export { canonicalJson, sameJson } from './json';
export {
  newTaskInputAt,
  previewNewTaskGroup,
  previewNewTaskRepeat,
  previewRowEditRepeat,
  repeatPlanInputs,
  type NewTaskAt,
} from './typed-tasks';
export { repeatsText, weekRows } from './repeat-phrase';
export type { TypedRepeatPreview } from './typed-repeat';
export { CHIP_TEXT, INHERITED_TEXT, SET_WITH_P_TEXT } from './commands/settings';
