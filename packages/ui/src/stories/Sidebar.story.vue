<script setup lang="ts">
import Sidebar from '../components/Sidebar.vue';
import ThemePair from './ThemePair.vue';
import { SYNC_LOCAL as LOCAL, SYNC_LOST, SYNC_PAUSED, SYNC_SYNCED, SYNC_SYNCING } from './sample';

const builtin = [
  { id: 'inbox', name: 'Inbox', icon: 'inbox', tone: 'acc', count: 3 },
  { id: 'today', name: 'Today', icon: 'star', tone: 'star', filled: true, count: 11 },
  { id: 'upcoming', name: 'Upcoming', icon: 'calendar', tone: 'red' },
  { id: 'anytime', name: 'Anytime', icon: 'layers', tone: 'anytime' },
  { id: 'someday', name: 'Someday', icon: 'archive', tone: 'someday' },
  { id: 'logbook', name: 'Logbook', icon: 'check', tone: 'logbook' },
] as const;
const groups = [
  {
    id: null, // Saved views: a heading with no menu ([UI-114])
    name: 'Saved views',
    views: [{ id: 's1', name: 'Deadlines ≤ 7 days', icon: 'filter' as const, count: 4 }],
  },
];
</script>

<template>
  <Story title="Sidebar" group="navigation">
    <Variant title="with saved views">
      <ThemePair height="620px"
        ><Sidebar :builtin="[...builtin]" :groups="groups" active-id="today" :sync="LOCAL" style="height: 100%"
      /></ThemePair>
    </Variant>
    <Variant title="sync: synced, and the relay out of reach">
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="SYNC_SYNCED" style="height: 100%"
      /></ThemePair>
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="SYNC_LOST" style="height: 100%"
      /></ThemePair>
    </Variant>
    <Variant title="trash open, with a count">
      <ThemePair height="620px"
        ><Sidebar
          :builtin="[...builtin]"
          :groups="groups"
          :active-id="null"
          :sync="LOCAL"
          :trash-count="12"
          screen="trash"
          style="height: 100%"
      /></ThemePair>
    </Variant>
    <Variant title="sync: each state's dot (local only, syncing, synced, paused)">
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="LOCAL" style="height: 100%"
      /></ThemePair>
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="SYNC_SYNCING" style="height: 100%"
      /></ThemePair>
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="SYNC_SYNCED" style="height: 100%"
      /></ThemePair>
      <ThemePair height="160px"
        ><Sidebar :builtin="[]" :groups="[]" active-id="today" :sync="SYNC_PAUSED" style="height: 100%"
      /></ThemePair>
    </Variant>
  </Story>
</template>
