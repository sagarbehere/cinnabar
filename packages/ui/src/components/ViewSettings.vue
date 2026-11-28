<script setup lang="ts">
// [UI-58] Settings → Views: a list of every view and a panel for the selected one, like
// Settings → Properties ([PROP-19]).
import { computed, nextTick, ref, watch } from 'vue';
import { VIEW_SETTINGS_KEYS } from '@cinnabar/core';
import { VIEW_ICON_SIZE } from '../logic/icons';
import { useCommand } from '../logic/key-hints';
import { bindKeys, isTextField, useKeymap } from '../logic/keymap';
import CommandButton from './CommandButton.vue';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsList from './SettingsList.vue';
import SettingsItem from './SettingsItem.vue';
import SettingsPanel from './SettingsPanel.vue';
import CommandSwitch from './CommandSwitch.vue';
import SidebarGroupPanel from './SidebarGroupPanel.vue';
import type { SettingsViewGroup } from '../logic/screens';

const props = defineProps<{
  views: SettingsViewGroup[];
  /** The selected item: a view's id or a sidebar group's ([UI-58], ADR 218). */
  selectedId: string | null;
  /** [DATA-44] Why the last group name typed was refused. */
  groupError?: string | null | undefined;
  /** [CMD-62] A request to focus a group's name field (null: the new group's). */
  groupFocus?: { id: string | null; n: number } | undefined;
}>();
const emit = defineEmits<{
  select: [id: string];
  'rename-group': [id: string, name: string];
  'create-group': [name: string];
  /** A name field asked for (`groupFocus`) has the focus: the request is spent. */
  'group-focused': [];
  /** [UI-58] `VIEW_SETTINGS_KEYS`: the selected view or group, up or down. */
  move: [dir: 'up' | 'down'];
}>();
// [UI-58] ADR 218 decision 4: `VIEW_SETTINGS_KEYS` move the selected item, as they move a task; in a text field they stay the field's.
const moveBy = (dir: 'up' | 'down') => () =>
  isTextField(document.activeElement) ? undefined : () => emit('move', dir);
useKeymap({ layer: 'screen', run: bindKeys(VIEW_SETTINGS_KEYS, { moveUp: moveBy('up'), moveDown: moveBy('down') }) });
const { titleOf } = useCommand();

const yours = computed(() => props.views.filter((g) => !g.builtin));
const builtins = computed(() => props.views.filter((g) => g.builtin).flatMap((g) => g.views));
const all = computed(() => props.views.flatMap((g) => g.views));
/** The selected view, or the selected group ([UI-74]: the app keeps it on the list). */
const selected = computed(() => all.value.find((v) => v.id === props.selectedId) ?? null);
const selectedGroup = computed(() => {
  const g = props.views.find((x) => x.id !== null && x.id === props.selectedId);
  return g && g.id !== null ? { ...g, id: g.id } : null;
});

// [UI-58] *New sidebar group*: a name field; Enter makes the group, which the app then selects, emptying the field.
const newName = ref('');
const newField = ref<HTMLInputElement | null>(null);
/** Which field the last refusal is for: the new group's, or the selected group's name. */
const typedIn = ref<'new' | 'rename'>('rename');
function create() {
  typedIn.value = 'new';
  emit('create-group', newName.value);
}
function rename(name: string) {
  if (!selectedGroup.value) return;
  typedIn.value = 'rename';
  emit('rename-group', selectedGroup.value.id, name);
}
watch(
  () => props.selectedId,
  () => (newName.value = ''),
);
/** The request for the selected group's name field, if it is for that group. */
const renameFocus = computed(() =>
  props.groupFocus && props.groupFocus.id !== null && props.groupFocus.id === selectedGroup.value?.id
    ? props.groupFocus.n
    : 0,
);
watch(
  () => props.groupFocus?.n,
  async () => {
    if (props.groupFocus?.id !== null || !props.groupFocus.n) return;
    await nextTick();
    newField.value?.focus();
    emit('group-focused');
  },
  { immediate: true },
);
</script>

<template>
  <div class="settings-views">
    <SettingsList label="Views" :selected="selected?.id ?? null">
      <div class="section section-label">Yours</div>
      <p v-if="!yours.length" class="empty">
        Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.
      </p>
      <template v-for="g in yours" :key="g.id ?? g.name">
        <SettingsItem
          v-if="g.id !== null"
          class="group-row"
          :active="g.id === selectedGroup?.id"
          :data-id="g.id"
          @click="emit('select', g.id)"
        >
          <span class="name">{{ g.name }}</span
          ><span v-if="g.jumps" class="off">{{ g.jumps }}</span>
        </SettingsItem>
        <div v-else class="sub">{{ g.name }}</div>
        <p v-if="g.id !== null && !g.views.length" class="none">No views yet</p>
        <SettingsItem
          v-for="v in g.views"
          :key="v.id"
          class="in-group"
          :active="v.id === selected?.id"
          :data-id="v.id"
          @click="emit('select', v.id)"
        >
          <span class="name">{{ v.name }}</span
          ><span v-if="!v.pinned" class="off">not in sidebar</span>
        </SettingsItem>
      </template>
      <form class="new-group" @submit.prevent="create">
        <input
          ref="newField"
          v-model="newName"
          class="field form-control"
          :placeholder="titleOf('group.create')"
          :aria-label="titleOf('group.create')"
          spellcheck="false"
          autocomplete="off"
        />
      </form>
      <p v-if="groupError && typedIn === 'new'" class="error" role="alert">{{ groupError }}</p>
      <CommandButton command="view.new" label="New view" class="link text-button action-link"
        ><Icon name="plus" size="s" />New view</CommandButton
      >
      <div class="section section-label">Built-in</div>
      <SettingsItem
        v-for="v in builtins"
        :key="v.id"
        :active="v.id === selected?.id"
        :data-id="v.id"
        @click="emit('select', v.id)"
      >
        <span class="name">{{ v.name }}</span
        ><span v-if="!v.pinned" class="off">not in sidebar</span>
      </SettingsItem>
      <!-- [VIEW-02] Built-in views can be deleted; this brings them back. -->
      <CommandButton v-slot="{ label }" command="view.restoreBuiltins" class="link text-button action-link"
        >↺ {{ label }}</CommandButton
      >
    </SettingsList>

    <SettingsPanel v-if="selected" label="View" :eyebrow="selected.builtin ? 'Built-in view' : 'Your view'">
      <h2 class="title panel-title">{{ selected.name }}</h2>
      <div>
        <div class="field-label">Shows</div>
        <div class="filter">{{ selected.summary }}</div>
      </div>
      <label class="pin">
        <CommandSwitch
          :checked="selected.pinned"
          :label="`${selected.name} in sidebar`"
          on="view.pin"
          off="view.unpin"
          :view="selected.id"
        />
        <span>In sidebar</span>
        <span v-if="selected.pinned && selected.key" class="where">{{ selected.key }}</span>
      </label>
      <div class="place">
        <div class="field-label">Icon</div>
        <CommandButton
          command="view.setIcon"
          class="button"
          :view="selected.id"
          icon
          :label="`${titleOf('view.setIcon')}: ${selected.name}`"
          ><Icon :name="selected.icon" :size="VIEW_ICON_SIZE" class="tone-mute"
        /></CommandButton>
      </div>
      <div v-if="selected.group !== undefined" class="place">
        <div class="field-label">Sidebar group</div>
        <CommandButton
          command="view.moveToGroup"
          class="button"
          :view="selected.id"
          icon
          :label="`${titleOf('view.moveToGroup')}: ${selected.group}`"
          >{{ selected.group }}</CommandButton
        >
      </div>
      <div v-if="selected.pinned" class="moves wrap-row">
        <CommandButton
          v-slot="{ label }"
          command="view.moveUp"
          class="button"
          :view="selected.id"
          :disabled="!selected.moves.up"
          >{{ label }}</CommandButton
        >
        <CommandButton
          v-slot="{ label }"
          command="view.moveDown"
          class="button"
          :view="selected.id"
          :disabled="!selected.moves.down"
          >{{ label }}</CommandButton
        >
      </div>
      <CommandButton v-slot="{ label }" command="view.edit" class="button edit" :view="selected.id">{{
        label
      }}</CommandButton>

      <div class="boxes">
        <SettingsBox v-if="selected.known" title="Reset view">
          <p>Puts back the filter, sort, display and icon the app first gave it.</p>
          <template #action
            ><ConfirmButton
              command="view.reset"
              label="Reset…"
              :armed-label="`Reset ${selected.name}`"
              :subject="selected.id"
              :view="selected.id"
          /></template>
        </SettingsBox>
        <SettingsBox title="Delete view">
          <p>
            Deletes the view, not its tasks. Can be undone<template v-if="selected.known"
              >; “{{ titleOf('view.restoreBuiltins') }}” brings it back</template
            >.
          </p>
          <template #action
            ><ConfirmButton
              command="view.delete"
              label="Delete…"
              :armed-label="`Delete ${selected.name}`"
              :subject="selected.id"
              :view="selected.id"
          /></template>
        </SettingsBox>
      </div>
    </SettingsPanel>
    <SidebarGroupPanel
      v-else-if="selectedGroup"
      :group="selectedGroup"
      :error="typedIn === 'rename' ? (groupError ?? null) : null"
      :focus="renameFocus"
      @rename="rename"
      @focused="emit('group-focused')"
    />
  </div>
</template>

<style scoped>
.settings-views {
  display: flex;
  height: 100%;
  min-height: 0;
}

.sub {
  padding: var(--space-2) var(--space-3) var(--space-1);
  font-size: var(--text-note);
  font-weight: var(--weight-strong);
  color: var(--mute);
}

.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.off {
  flex-shrink: 0;
  font-size: var(--text-hint);
  font-weight: var(--weight-regular);
  color: var(--mute);
}

.link {
  margin-top: var(--space-3);
}

.none {
  margin: 0;
  padding: var(--space-half) var(--space-3) var(--space-1) var(--space-8); /* under its group, as its views */
  font-size: var(--text-hint);
  color: var(--mute);
}

/* [UI-58] Under "Yours", a group's views and Saved views' sit under their row or heading, as in the sidebar. */
.item.in-group {
  padding-left: var(--space-8);
}

.new-group {
  margin-top: var(--space-3);
  padding: 0 var(--space-3);
}

.new-group .field {
  width: 100%;
}

.place {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
}

.filter {
  display: inline-block;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: var(--text-ui);
}

.pin {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--press-min); /* [UI-32] the switch's press is its whole line under a finger */
  font-size: var(--text-body);
  cursor: pointer;
}

.where {
  font-size: var(--text-note);
  color: var(--mute);
}

.edit {
  align-self: flex-start;
}

.boxes {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.error {
  color: var(--red);
}
</style>
