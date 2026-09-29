<script setup lang="ts">
import PropertySettings, { type EditableProperty } from '../components/PropertySettings.vue';
import SettingsScreen, { type SettingsViewGroup } from '../components/SettingsScreen.vue';
import ThemePair from './ThemePair.vue';

const properties: EditableProperty[] = [
  { id: 'p', key: 'priority', name: 'Priority', type: 'select', show_as_chip: true, inherited: false, options: [
    { id: 'p1', label: 'P1', color: 'red' }, { id: 'p2', label: 'P2', color: 'star' }, { id: 'p3', label: 'P3', color: 'acc' },
  ] },
  { id: 'e', key: 'estimate', name: 'Estimate', type: 'duration', show_as_chip: true, inherited: false, options: [] },
  { id: 'w', key: 'waiting_on', name: 'Waiting on', type: 'text', show_as_chip: false, inherited: true, options: [] },
];
const usage = { tasks: 7, views: ['This week'], optionCounts: { p1: 4, p2: 2, p3: 0 } };
const shortcuts = [{ title: 'Command palette', keys: '⌘K' }, { title: 'New task', keys: 'N' }, { title: 'Settings…', keys: '⌘,' }];
const views: SettingsViewGroup[] = [
  { name: 'Projects', views: [
    { id: 'a', name: 'Todo app', summary: 'open · under:"Todo app"', builtin: false, pinned: true },
    { id: 'b', name: 'Garden', summary: 'open · under:"Garden"', builtin: false, pinned: false },
  ] },
  { name: 'Built-in · always in the sidebar', views: [
    { id: 'i', name: 'Inbox', summary: 'open · inbox · no do · no tags · !someday', builtin: true, pinned: true },
    { id: 't', name: 'Today', summary: 'open · (do ≤ today | due ≤ today | deadline ≤ today) · by top-level task', builtin: true, pinned: true },
  ] },
];
</script>

<template>
  <Story title="SettingsScreen" group="settings">
    <Variant title="general">
      <ThemePair width="900px" height="420px">
        <SettingsScreen section="general" :week-start="1" theme="system" :shortcuts="shortcuts" />
      </ThemePair>
    </Variant>
    <Variant title="properties">
      <ThemePair width="1200px" height="820px">
        <SettingsScreen section="properties" :week-start="1" theme="system" :shortcuts="shortcuts">
          <template #properties>
            <PropertySettings :properties="properties" selected-key="priority" :usage="usage" :preview="null" :builtin-inherited="{ inbox: true, someday: true, do_date: false, due_date: true, deadline: true }" />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <Variant title="property type change preview">
      <ThemePair width="1200px" height="820px">
        <SettingsScreen section="properties" :week-start="1" theme="system" :shortcuts="shortcuts">
          <template #properties>
            <PropertySettings
              :properties="properties" selected-key="waiting_on" :usage="{ tasks: 3, views: [], optionCounts: {} }"
              :preview="{ type: 'number', values: 3, failures: 2, safe: false }"
            />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <Variant title="data">
      <ThemePair width="900px" height="420px">
        <SettingsScreen section="data" :week-start="1" theme="system" :shortcuts="shortcuts" />
      </ThemePair>
    </Variant>
    <Variant title="views">
      <ThemePair width="900px" height="520px">
        <SettingsScreen section="views" :week-start="1" theme="system" :shortcuts="shortcuts" :views="views" />
      </ThemePair>
    </Variant>
  </Story>
</template>
