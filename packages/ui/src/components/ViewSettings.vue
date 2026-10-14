<script setup lang="ts">
// [UI-58] Settings → Views: a list of every view and a panel for the selected one, like
// Settings → Properties ([PROP-19]).
import { computed } from 'vue';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsList from './SettingsList.vue';
import Switch from './Switch.vue';

/** One view in the list. */
export interface SettingsView {
  id: string;
  name: string;
  /** The filter as the header's pill shows it. */
  summary: string;
  builtin: boolean;
  pinned: boolean;
  /** Where it sits in the sidebar: "in the “Projects” group", or its jump key as shown (Mod+2). */
  where?: string | undefined;
}
/** Each sidebar group of your views, then the built-in ones. */
export interface SettingsViewGroup {
  name: string;
  /** The built-in views' group. */
  builtin?: boolean | undefined;
  views: SettingsView[];
}

const props = defineProps<{ views: SettingsViewGroup[]; selectedId: string | null }>();
const emit = defineEmits<{
  select: [id: string];
  new: [];
  edit: [id: string];
  pin: [id: string, pinned: boolean];
  restore: [];
}>();

const yours = computed(() => props.views.filter((g) => !g.builtin));
const builtins = computed(() => props.views.filter((g) => g.builtin).flatMap((g) => g.views));
const all = computed(() => props.views.flatMap((g) => g.views));
/** The selected view ([UI-74]: the app keeps it on the list). */
const selected = computed(() => all.value.find((v) => v.id === props.selectedId) ?? null);
</script>

<template>
  <div class="settings-views">
    <SettingsList label="Views" :selected="selected?.id ?? null">
      <div class="section">Yours</div>
      <p v-if="!yours.length" class="empty">Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.</p>
      <template v-for="g in yours" :key="g.name">
        <div class="sub">{{ g.name }}</div>
        <button
          v-for="v in g.views" :key="v.id" type="button" class="item" :class="{ active: v.id === selected?.id }" :data-id="v.id"
          :aria-current="v.id === selected?.id ? 'true' : undefined" @click="emit('select', v.id)"
        >
          <span class="name">{{ v.name }}</span><span v-if="!v.pinned" class="off">not in sidebar</span>
        </button>
      </template>
      <button type="button" class="link" @click="emit('new')"><Icon name="plus" :size="16" />New view</button>
      <div class="section">Built-in</div>
      <button
        v-for="v in builtins" :key="v.id" type="button" class="item" :class="{ active: v.id === selected?.id }" :data-id="v.id"
        :aria-current="v.id === selected?.id ? 'true' : undefined" @click="emit('select', v.id)"
      >
        <span class="name">{{ v.name }}</span><span v-if="!v.pinned" class="off">not in sidebar</span>
      </button>
      <!-- [VIEW-02] Built-in views can be deleted; this brings them back. -->
      <button type="button" class="link" @click="emit('restore')">↺ Restore built-in views</button>
    </SettingsList>

    <section v-if="selected" class="panel" aria-label="View">
      <div class="eyebrow">{{ selected.builtin ? 'Built-in view' : 'Your view' }}</div>
      <h2 class="title">{{ selected.name }}</h2>
      <div>
        <div class="label">Shows</div>
        <div class="filter">{{ selected.summary }}</div>
      </div>
      <label class="pin">
        <Switch :checked="selected.pinned" :label="`${selected.name} in sidebar`" @change="emit('pin', selected.id, $event)" />
        <span>In sidebar</span>
        <span v-if="selected.pinned && selected.where" class="where">{{ selected.where }}</span>
      </label>
      <button type="button" class="button" @click="emit('edit', selected.id)">Edit view…</button>

      <div class="boxes">
        <SettingsBox v-if="selected.builtin" title="Reset view">
          <p>Puts back the filter, sort and display the app first gave it.</p>
          <template #action><ConfirmButton command="view.reset" label="Reset…" :armed-label="`Reset ${selected.name}`" :subject="selected.id" :view="selected.id" /></template>
        </SettingsBox>
        <SettingsBox title="Delete view">
          <p>Deletes the view, not its tasks. Can be undone<template v-if="selected.builtin">; “Restore built-in views” brings it back</template>.</p>
          <template #action><ConfirmButton command="view.delete" label="Delete…" :armed-label="`Delete ${selected.name}`" :subject="selected.id" :view="selected.id" /></template>
        </SettingsBox>
      </div>
    </section>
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
  font-size: 13px;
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
  font-size: 12.5px;
  font-weight: 400;
  color: var(--mute);
}

.link {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  cursor: pointer;
}

.panel {
  flex: 1;
  min-width: 0;
  max-width: 760px;
  box-sizing: border-box;
  padding: 8px 40px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.title {
  margin: -12px 0 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 500;
}

.label {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--mute);
}

.filter {
  display: inline-block;
  padding: 8px 12px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: 14px;
}

.pin {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 15px;
  cursor: pointer;
}

.where {
  font-size: 13px;
  color: var(--mute);
}

.button {
  align-self: flex-start;
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}

.boxes {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

</style>
