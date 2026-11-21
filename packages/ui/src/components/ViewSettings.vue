<script setup lang="ts">
// [UI-58] Settings → Views: a list of every view and a panel for the selected one, like
// Settings → Properties ([PROP-19]).
import { computed } from 'vue';
import { useCommand } from '../logic/key-hints';
import CommandButton from './CommandButton.vue';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsList from './SettingsList.vue';
import SettingsItem from './SettingsItem.vue';
import SettingsPanel from './SettingsPanel.vue';
import CommandSwitch from './CommandSwitch.vue';
import type { SettingsViewGroup } from '../logic/screens';

const props = defineProps<{ views: SettingsViewGroup[]; selectedId: string | null }>();
const emit = defineEmits<{ select: [id: string] }>();
const { titleOf } = useCommand();

const yours = computed(() => props.views.filter((g) => !g.builtin));
const builtins = computed(() => props.views.filter((g) => g.builtin).flatMap((g) => g.views));
const all = computed(() => props.views.flatMap((g) => g.views));
/** The selected view ([UI-74]: the app keeps it on the list). */
const selected = computed(() => all.value.find((v) => v.id === props.selectedId) ?? null);
</script>

<template>
  <div class="settings-views">
    <SettingsList label="Views" :selected="selected?.id ?? null">
      <div class="section section-label">Yours</div>
      <p v-if="!yours.length" class="empty">
        Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.
      </p>
      <template v-for="g in yours" :key="g.name">
        <div class="sub">{{ g.name }}</div>
        <SettingsItem
          v-for="v in g.views"
          :key="v.id"
          :active="v.id === selected?.id"
          :data-id="v.id"
          @click="emit('select', v.id)"
        >
          <span class="name">{{ v.name }}</span
          ><span v-if="!v.pinned" class="off">not in sidebar</span>
        </SettingsItem>
      </template>
      <CommandButton command="view.new" label="New view" class="link text-button action-link"
        ><Icon name="plus" :size="16" />New view</CommandButton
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
        <span v-if="selected.pinned && selected.where" class="where">{{ selected.where }}</span>
      </label>
      <CommandButton v-slot="{ label }" command="view.edit" class="button edit" :view="selected.id">{{
        label
      }}</CommandButton>

      <div class="boxes">
        <SettingsBox v-if="selected.known" title="Reset view">
          <p>Puts back the filter, sort and display the app first gave it.</p>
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
  </div>
</template>

<style scoped>
.settings-views {
  display: flex;
  height: 100%;
  min-height: 0;
}

.sub {
  padding: 10px 12px 4px;
  font-size: var(--text-note);
  font-weight: 600;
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
  font-weight: 400;
  color: var(--mute);
}

.link {
  margin-top: 12px;
}

.filter {
  display: inline-block;
  padding: 8px 12px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: var(--text-ui);
}

.pin {
  display: flex;
  align-items: center;
  gap: 12px;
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
  gap: 12px;
}
</style>
