<script setup lang="ts">
import PaneHeader from '../components/PaneHeader.vue';
import ViewHeader from '../components/ViewHeader.vue';
import { SYNC_LOST, SYNC_SYNCED } from './sample';
import ThemePair from './ThemePair.vue';

// [UI-24] [UI-84] R-264: the phone's bar, at 390px: a view's "‹ Views", the sync status ([UI-76], B-110) and "⋯" (D79),
// synced and with words (Can't reach relay), and a task's screen's "‹" and "⋯", one look.
const menu = [{ id: 'task.newSubtask' as const, label: 'New subtask' }];
const viewMenu = [{ id: 'view.edit' as const, label: 'Edit view…' }];
const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');
</script>

<template>
  <Story title="PhoneBar" group="list">
    <Variant title="a view's and a task's screen's, 390px wide" :setup-app="phone">
      <ThemePair width="390px">
        <ViewHeader title="Today" icon="star" tone="star" :filled="true" subtitle="Sunday, 27 September" filter-summary="do ≤ today · open" :back="true" :menu="viewMenu" :sync="SYNC_SYNCED" />
        <ViewHeader title="Today" icon="star" tone="star" :filled="true" subtitle="Sunday, 27 September" filter-summary="do ≤ today · open" :back="true" :menu="viewMenu" :sync="SYNC_LOST" />
        <PaneHeader close-label="Close" :phone="true" :menu="menu"><span>Send invoice</span></PaneHeader>
      </ThemePair>
    </Variant>
  </Story>
</template>
