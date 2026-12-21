<script setup lang="ts">
import TrashScreen, { type TrashRow } from '../components/TrashScreen.vue';
import type { MenuItem } from '../logic/menu';
import { storyItem } from './menu-items';
import ThemePair from './ThemePair.vue';

const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');

// [UI-63] A row's commands, as the store builds them from the registry.
const commands: MenuItem[] = [storyItem('trash.restore'), storyItem('trash.purge')];

const rows: TrashRow[] = [
  { id: 'a', title: 'Plan trip to Lisbon', subtasks: 4, when: 'Today 14:05' },
  { id: 'b', title: 'Call the plumber about the kitchen tap', subtasks: 0, when: 'Today 09:12' },
  { id: 'c', title: 'Old notes on the garden', subtasks: 1, when: 'Mon 28 Sep' },
  { id: 'd', title: 'Draft of the newsletter', subtasks: 0, when: 'Mon 21 Sep' },
];
</script>

<template>
  <Story title="TrashScreen" group="list">
    <Variant title="with a selected row">
      <ThemePair width="760px" height="360px"><TrashScreen :rows="rows" selected="b" :commands="commands" /></ThemePair>
    </Variant>
    <Variant title="empty">
      <ThemePair width="760px" height="240px"
        ><TrashScreen :rows="[]" :selected="null" :commands="commands"
      /></ThemePair>
    </Variant>
    <Variant title="on the phone: the phone’s bar, “‹” beside its icon and title ([UI-87], ADR 264)" :setup-app="phone">
      <ThemePair width="390px" height="360px"
        ><TrashScreen :rows="rows.slice(0, 2)" :selected="null" :commands="commands" phone
      /></ThemePair>
    </Variant>
  </Story>
</template>
