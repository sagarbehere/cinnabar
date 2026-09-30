<script setup lang="ts">
import Sidebar from '../components/Sidebar.vue';
import ThemePair from './ThemePair.vue';

const builtin = [
  { id: 'inbox', name: 'Inbox', icon: 'inbox', tone: 'acc', count: 3 },
  { id: 'today', name: 'Today', icon: 'star', tone: 'star', filled: true, count: 11 },
  { id: 'upcoming', name: 'Upcoming', icon: 'calendar', tone: 'red' },
  { id: 'anytime', name: 'Anytime', icon: 'layers', tone: 'anytime' },
  { id: 'someday', name: 'Someday', icon: 'archive', tone: 'someday' },
  { id: 'logbook', name: 'Logbook', icon: 'check', tone: 'logbook' },
] as const;
const groups = [{ id: 'saved', name: 'Saved views', views: [{ id: 's1', name: 'Deadlines ≤ 7 days', icon: 'filter' as const, count: 4 }] }];
</script>

<template>
  <Story title="Sidebar" group="navigation">
    <Variant title="with saved views">
      <ThemePair height="620px"><Sidebar :builtin="[...builtin]" :groups="groups" active-id="today" sync-label="Local only" platform="mac" style="height: 100%" /></ThemePair>
    </Variant>
    <Variant title="trash open, with a count">
      <ThemePair height="620px"><Sidebar :builtin="[...builtin]" :groups="groups" :active-id="null" sync-label="Local only" platform="mac" :trash-count="12" screen="trash" style="height: 100%" /></ThemePair>
    </Variant>
  </Story>
</template>
