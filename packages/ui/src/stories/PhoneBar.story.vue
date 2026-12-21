<script setup lang="ts">
import PaneHeader from '../components/PaneHeader.vue';
import PhoneScreenTop from '../components/PhoneScreenTop.vue';
import { SCREEN_ICONS } from '../logic/icons';
import ViewHeader from '../components/ViewHeader.vue';
import { SYNC_LOST, SYNC_SYNCED } from './sample';
import ThemePair from './ThemePair.vue';

// [UI-24] [UI-84] the phone's bar, at 390px: a view's "‹", its name (ADR 193), the sync status ([UI-76]) and
// "⋯", synced and with words (Can't reach relay), with its date line or a need of repair in its place; a screen's
// (ADR 264), the Trash's with its icon and a Settings section's without; and a task's screen's "‹" and "⋯", one look.
const menu = [{ id: 'task.newSubtask' as const, label: 'New subtask' }];
const viewMenu = [{ id: 'view.edit' as const, label: 'Edit view…' }];
const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');
</script>

<template>
  <Story title="PhoneBar" group="list">
    <Variant title="a view's and a task's screen's, 390px wide" :setup-app="phone">
      <ThemePair width="390px">
        <ViewHeader
          title="Today"
          icon="star"
          tone="star"
          :filled="true"
          date="Sunday, 27 September"
          filter-summary="do ≤ today · open"
          :back="true"
          :menu="viewMenu"
          :sync="SYNC_SYNCED"
        />
        <ViewHeader
          title="Today"
          icon="star"
          tone="star"
          :filled="true"
          date="Sunday, 27 September"
          :count="['1 task', '8 in Someday']"
          filter-summary="do ≤ today · open"
          :back="true"
          :menu="viewMenu"
          :sync="SYNC_LOST"
        />
        <ViewHeader
          title="Errands and phone calls this week"
          icon="list"
          date="Sunday, 27 September"
          :count="['0 tasks']"
          filter-summary="Needs repair: Unknown field “energy”."
          problem="Needs repair: Unknown field “energy”."
          :back="true"
          :menu="viewMenu"
          :sync="SYNC_SYNCED"
        />
        <PhoneScreenTop title="Trash" :icon="SCREEN_ICONS.trash" />
        <PhoneScreenTop title="General" />
        <PaneHeader close-label="Close" :phone="true" :menu="menu"><span>Send invoice</span></PaneHeader>
      </ThemePair>
    </Variant>
  </Story>
</template>
