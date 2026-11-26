// Vue components, presentation logic and composables. No business rules: actions are dispatched
// as commands by the app. What may live here, and what belongs in core, is the test in
// docs/architecture.md §2 (ADR 075). The logic alone is `@cinnabar/ui/logic` (ADR 112). The
// components listed are those the app draws (ADR 116); a story or a parent imports its `.vue` file.
export * from './logic';
export { default as AppShell } from './components/AppShell.vue';
export { default as CommandButton } from './components/CommandButton.vue';
export { default as ConfirmDialog } from './components/ConfirmDialog.vue';
export { default as FatalMessage } from './components/FatalMessage.vue';
export { default as ClearedStorage } from './components/ClearedStorage.vue';
export { default as WorkingDialog } from './components/WorkingDialog.vue';
export { default as DetailPane } from './components/DetailPane.vue';
export { default as BulkPane } from './components/BulkPane.vue';
export { default as Icon } from './components/Icon.vue';
export { default as PickerDialog } from './components/PickerDialog.vue';
export { default as Sidebar } from './components/Sidebar.vue';
export { default as TaskList } from './components/TaskList.vue';
export { default as Toast } from './components/Toast.vue';
export { default as FloatingAdd } from './components/FloatingAdd.vue';
export { default as SelectionBar } from './components/SelectionBar.vue';
export { default as ViewHeader } from './components/ViewHeader.vue';
export { default as QuickFilterBar } from './components/QuickFilterBar.vue';
export { default as HelpPane } from './components/HelpPane.vue';
export { default as FilterSyntaxHelp } from './components/FilterSyntaxHelp.vue';
export { default as AboutHelp } from './components/AboutHelp.vue';
export { default as LicenceHelp } from './components/LicenceHelp.vue';
export { default as OpenSourceHelp } from './components/OpenSourceHelp.vue';
export { default as DiagnosticsHelp } from './components/DiagnosticsHelp.vue';
export { default as CreatingTasksHelp } from './components/CreatingTasksHelp.vue';
export { default as ShortcutsHelp } from './components/ShortcutsHelp.vue';
export { default as PropertySettings } from './components/PropertySettings.vue';
export { default as SettingsScreen } from './components/SettingsScreen.vue';
export { default as SyncDialog } from './components/SyncDialog.vue';
export { default as UpdateBanner } from './components/UpdateBanner.vue';
export { default as AddDeviceDialog } from './components/AddDeviceDialog.vue';
export { default as TextSizePanel } from './components/TextSizePanel.vue';
export { default as RepeatBuilder } from './components/RepeatBuilder.vue';
export { default as JoinHint } from './components/JoinHint.vue';
export { default as HelpScreen } from './components/HelpScreen.vue';
export { default as TrashScreen } from './components/TrashScreen.vue';
export { default as ViewEditor } from './components/ViewEditor.vue';
export { default as DragOverlay } from './components/DragOverlay.vue';
export { default as ViewNotice } from './components/ViewNotice.vue';
