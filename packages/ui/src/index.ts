// Vue components, presentation logic and composables. No business rules: actions are dispatched
// as commands by the app. What may live here, and what belongs in core, is the test in
// docs/architecture.md §2 (ADR 075). The logic alone is `@cinnabar/ui/logic` (ADR 112).
export * from './logic';
export { default as AppShell } from './components/AppShell.vue';
export { default as Checkbox } from './components/Checkbox.vue';
export { default as CommandButton } from './components/CommandButton.vue';
export { default as ConfirmDialog, type ConfirmChoice } from './components/ConfirmDialog.vue';
export { default as ContextMenu } from './components/ContextMenu.vue';
export { default as Chip } from './components/Chip.vue';
export { default as DetailPane, type DetailTask } from './components/DetailPane.vue';
export { default as BulkPane } from './components/BulkPane.vue';
export { default as DisclosureChevron } from './components/DisclosureChevron.vue';
export { default as FieldRow } from './components/FieldRow.vue';
export { default as FilterPill } from './components/FilterPill.vue';
export { default as Icon } from './components/Icon.vue';
export { default as PickerDialog } from './components/PickerDialog.vue';
export { default as PropertyEditor, type PropertyField } from './components/PropertyEditor.vue';
export { default as Sidebar, type SidebarDrop, type SidebarGroup, type SidebarView } from './components/Sidebar.vue';
export { default as SidebarLink } from './components/SidebarLink.vue';
export { default as TaskList } from './components/TaskList.vue';
export { default as TaskRow } from './components/TaskRow.vue';
export { default as Toast } from './components/Toast.vue';
export { default as ViewHeader } from './components/ViewHeader.vue';
export { default as QuickFilterBar } from './components/QuickFilterBar.vue';
export { default as HelpPane } from './components/HelpPane.vue';
export { default as FilterSyntaxHelp } from './components/FilterSyntaxHelp.vue';
export { default as CreatingTasksHelp } from './components/CreatingTasksHelp.vue';
export { default as ShortcutsHelp } from './components/ShortcutsHelp.vue';
export { default as PropertySettings } from './components/PropertySettings.vue';
export { default as SettingsScreen } from './components/SettingsScreen.vue';
export { default as TagSettings, type SettingsTag } from './components/TagSettings.vue';
export { default as ViewSettings } from './components/ViewSettings.vue';
export { default as HelpScreen } from './components/HelpScreen.vue';
export { default as TrashScreen, type TrashRow } from './components/TrashScreen.vue';
export { default as ViewEditor } from './components/ViewEditor.vue';
export { default as DragOverlay } from './components/DragOverlay.vue';
export { default as ViewNotice } from './components/ViewNotice.vue';
