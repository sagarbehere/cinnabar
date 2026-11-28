<script setup lang="ts">
// [UI-74] The list of a Settings list and panel (Views, Tags, Properties). ↑ ↓ and J K reach it from
// anywhere on its tab as the app's `selection.up`/`selection.down` ([CMD-51], ADR 102); while the list
// has the focus, the focus follows the selected item (the one marked `aria-current`). It also draws
// the three lists alike (R-26): the column, its headings (`.section`), items (`SettingsItem`, which owns
// `aria-current`: `.item`, `.active`) and the empty note (`.empty`), given by each screen in the slot. On the phone it
// is a screen of its own, its panel another ([UI-87], `useSettingsPart`).
import { nextTick, ref, watch } from 'vue';
import { useSettingsPart } from '../logic/settings-part';

const props = defineProps<{ label: string; selected: string | null }>();

const part = useSettingsPart();
const nav = ref<HTMLElement>();
const focusSelected = () => nav.value?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
watch(
  () => props.selected,
  async () => {
    if (!nav.value?.contains(document.activeElement)) return; // a change from elsewhere doesn't take focus
    await nextTick();
    focusSelected();
  },
);
// [UI-87] R-276, R-285: on the phone, back from an item's panel to this list, the item it showed has the focus.
watch(part, async (now, was) => {
  if (now !== 'list' || was !== 'panel') return;
  await nextTick();
  focusSelected();
});
</script>

<template>
  <nav
    v-show="part() !== 'panel'"
    ref="nav"
    class="settings-list"
    :class="{ alone: part() === 'list' }"
    :aria-label="label"
  >
    <slot />
  </nav>
</template>

<style scoped>
.settings-list {
  width: var(--settings-list-w);
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 8px 16px 24px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.settings-list.alone {
  flex: 1;
  width: auto;
  padding: 0 8px 24px;
  border-right: 0;
}

:slotted(.section) {
  padding: 18px 12px 8px;
}

:slotted(.item) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: max(
    var(--settings-item-h),
    var(--press-min)
  ); /* [UI-32] a finger's press under one; [UI-118] a wrapped name grows it */
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-body);
  cursor: pointer;
}

:slotted(.item.active) {
  background: var(--nav-sel);
  font-weight: var(--weight-strong);
}

:slotted(.empty) {
  margin: 0;
  padding: 0 12px;
  font-size: var(--text-note);
  color: var(--mute);
}
</style>
