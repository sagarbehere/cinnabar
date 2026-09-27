<script setup lang="ts">
import DragOverlay from '../components/DragOverlay.vue';
import Sidebar from '../components/Sidebar.vue';
import ThemePair from './ThemePair.vue';
import { chips } from './sample';

const builtin = [
  { id: 'inbox', name: 'Inbox', icon: 'inbox' as const, tone: 'acc', count: 3 },
  { id: 'today', name: 'Today', icon: 'star' as const, tone: 'star', filled: true, count: 11 },
  { id: 'week', name: 'This week', icon: 'week' as const, tone: 'ok', count: 19 },
  { id: 'anytime', name: 'Anytime', icon: 'layers' as const, tone: 'anytime' },
];
const groups = [{ id: 'saved', name: 'Saved views', views: [
  { id: 'deadlines', name: 'Deadlines ≤ 7 days', icon: 'filter' as const, count: 4 },
  { id: 'energy', name: 'High energy, < 1h', icon: 'filter' as const, count: 6 },
] }];
const drop = { targets: { inbox: true, today: true, week: true, anytime: true, deadlines: false, energy: true }, overId: 'week' };
</script>

<template>
  <Story title="DragOverlay" group="list">
    <Variant title="over a sidebar view">
      <ThemePair width="860px" height="480px">
        <div style="display: flex; height: 100%">
          <Sidebar :builtin="builtin" :groups="groups" active-id="today" sync-label="Local only" platform="mac" :drop="drop" />
          <DragOverlay
            :ghost="{ title: 'Call electrician about the inverter', chips: [{ kind: 'tag', text: '#calls', tone: 'accent' }], count: 1, x: 200, y: 110 }"
            :callout="{ text: 'do → Today', x: 264, y: 104 }"
            :hint="[{ text: 'Drop on a view to make the task match it' }, { text: 'faded views can’t infer a value' }, { text: 'Esc cancels' }]"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="re-nesting hint">
      <ThemePair width="860px" height="200px">
        <DragOverlay
          :ghost="{ title: 'Headless Node client on VPS', chips: chips.sql, count: 2, x: 120, y: 40 }"
          :hint="[{ text: 'Nest under' }, { text: 'iOS persistence test', strong: true, joined: true }, { text: 'move left or right to change depth' }, { text: 'Esc cancels' }]"
        />
      </ThemePair>
    </Variant>
  </Story>
</template>
