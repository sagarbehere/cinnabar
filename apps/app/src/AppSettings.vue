<script setup lang="ts">
// Settings ([UI-22]), wired to the store: what each section shows, and where its changes go. Properties' section is
// its own panel, in the screen's slot.
import { PropertySettings, SettingsScreen } from '@cinnabar/ui';
import { versionText } from '@cinnabar/core/app-info';
import { BUILD } from './build-info';
import type { AppStore } from './store';

defineProps<{ store: AppStore }>();
</script>

<template>
  <SettingsScreen
    :section="store.state.settings.section"
    :phone-screen="store.state.phone ? store.state.settings.phoneScreen : null"
    :week-start="store.weekStart.value"
    :workdays="store.workdays.value"
    :time-format="store.timeFormat.value"
    :morning-time="store.morningTime.value"
    :notify="store.notifyShown.value"
    :wakes="store.wakeLines.value"
    :detailed="store.state.detailedTiming"
    @copy-wakes="store.copyWakeLog()"
    @clear-wakes="store.clearWakeLog()"
    :theme="store.themePreference.value"
    :text-size="store.textSize.value"
    :device-name="store.state.settings.device"
    :device-error="store.state.settings.deviceError"
    :device-focus="store.state.settings.deviceFocus"
    @device-name="(n) => store.settings.actions.deviceName(n)"
    @device-name-reset="store.settings.actions.deviceNameReset()"
    @section="(k) => store.openSettings(k)"
    :keep="store.settings.keep.value"
    :version="versionText(BUILD)"
    :views="store.settings.views.value"
    :selected-views-item="store.state.settings.selectedViewsItem"
    @views-select="(id) => store.settings.selectViewsItem(id)"
    :group-error="store.state.settings.groupError"
    :group-focus="store.state.settings.groupFocus"
    @group-rename="(id, name) => store.settings.actions.renameGroup(id, name)"
    @group-create="(name) => store.settings.actions.createGroup(name)"
    @group-focused="store.settings.actions.groupFocusTaken()"
    @views-move="(dir) => store.settings.actions.moveItem(dir)"
    :tags="store.state.tags"
    :selected-tag="store.state.settings.selectedTag"
    :tag-views="store.state.settings.tagViews"
    :tag-error="store.state.settings.tagError"
    :relay="store.state.sync.relay"
    :sync="store.sync.shown.value"
    :account-id="store.sync.accountId"
    @copy-owner-id="store.sync.actions.copyOwnerId()"
    :paused="store.state.sync.paused"
    @tag-select="(t) => store.settings.tagActions.select(t)"
    @tag-rename="(f, t, m) => store.settings.tagActions.rename(f, t, m)"
  >
    <template #properties>
      <PropertySettings
        :properties="store.settings.editableProperties.value"
        :selected-id="store.state.settings.selectedProperty"
        :selected-builtin="store.state.settings.selectedBuiltin"
        :builtin-chip-notes="store.settings.builtinChipNotes.value"
        :usage="store.state.settings.usage"
        :preview="store.state.settings.preview"
        :key-error="store.state.settings.keyError"
        :key-confirm="store.state.settings.keyConfirm"
        :builtin-inherited="store.settings.builtinInherited.value"
        :builtin-chips="store.settings.builtinChips.value"
        @select="(id) => store.settings.actions.select(id)"
        @select-builtin="(f) => store.settings.actions.selectBuiltin(f)"
        @rename="(id, n) => store.settings.actions.rename(id, n)"
        @rename-confirm="(id, n) => store.settings.actions.rename(id, n, true)"
        @rename-cancel="store.settings.actions.cancelKeyTakeover()"
        @preview-type="(id, t) => store.settings.actions.previewType(id, t)"
      />
    </template>
  </SettingsScreen>
</template>
