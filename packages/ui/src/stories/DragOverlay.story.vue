<script setup lang="ts">
import DragOverlay from '../components/DragOverlay.vue';
import Sidebar from '../components/Sidebar.vue';
import ThemePair from './ThemePair.vue';
import { chips, SYNC_LOCAL as LOCAL } from './sample';

const builtin = [
  { id: 'inbox', name: 'Inbox', icon: 'inbox' as const, tone: 'acc' as const, count: 3 },
  { id: 'today', name: 'Today', icon: 'star' as const, tone: 'star' as const, filled: true, count: 11 },
  { id: 'anytime', name: 'Anytime', icon: 'layers' as const, tone: 'anytime' as const },
];
const groups = [
  {
    id: null, // Saved views: a heading with no menu ([UI-114])
    name: 'Saved views',
    views: [
      { id: 'deadlines', name: 'Deadlines ≤ 7 days', icon: 'filter' as const, count: 4 },
      { id: 'energy', name: 'High energy, < 1h', icon: 'filter' as const, count: 6 },
    ],
  },
];
const drop = { targets: { inbox: true, today: true, anytime: true, deadlines: false, energy: true }, overId: 'today' };
</script>

<template>
  <Story title="DragOverlay" group="list">
    <Variant title="over a sidebar view">
      <ThemePair width="860px" height="480px">
        <div style="display: flex; height: 100%">
          <Sidebar :builtin="builtin" :groups="groups" active-id="today" :sync="LOCAL" platform="mac" :drop="drop" />
          <DragOverlay
            :ghost="{
              title: 'Call electrician about the inverter',
              chips: [{ kind: 'tag', text: '#calls', tone: 'accent' }],
              count: 1,
              x: 200,
              y: 110,
            }"
            :callout="{ text: 'Do date → Today', x: 264, y: 104 }"
            :hint="[
              { text: 'Drop on a view to make the task match it' },
              { text: 'faded views can’t infer a value' },
              { text: 'Esc cancels' },
            ]"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="re-nesting hint">
      <ThemePair width="860px" height="200px">
        <DragOverlay
          :ghost="{ title: 'Headless Node client on VPS', chips: chips.sql, count: 2, x: 120, y: 40 }"
          :hint="[
            { text: 'Nest under' },
            { text: '“iOS persistence test”', strong: true, joined: true },
            { text: 'move left or right to change depth' },
            { text: 'Esc cancels' },
          ]"
        />
      </ThemePair>
    </Variant>
  </Story>
</template>
