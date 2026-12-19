<script setup lang="ts">
// [UI-21] The view editor's Layout section (R-158, split from ViewEditor.vue): how the list is shown, grouped,
// sorted and nested. It edits the editor's session, as ChipChooser does.
import { takeCheckboxTap } from '../logic/checkbox-tap';
import type { BelowChoice, CountChoice } from '@cinnabar/core';
import type { SchemaContext } from '@cinnabar/filter';
import { computed } from 'vue';
import { groupOption, groupOptions, groupOrderChoices, sortableFields } from '../logic/editor';
import type { ViewEditorSession } from '../logic/view-editor';
import Icon from './Icon.vue';

const props = defineProps<{ session: ViewEditorSession; ctx: SchemaContext }>();
const e = props.session;
const s = e.state;
const { sortFields, sortsSubtasks, timesFirst, countChoice, belowChoice } = e;

const selected = (ev: Event) => (ev.target as HTMLSelectElement).value;
const GROUPS = computed(() => groupOptions(props.ctx));
const groupValue = computed(() => groupOption(s.draft.group_by));
const order = computed(() => groupOrderChoices(s.draft.group_by, props.ctx));
const SORT_FIELDS = computed(() => sortableFields(props.ctx));
</script>

<template>
  <section aria-label="Layout">
    <div class="label section-label">Layout</div>
    <label class="field">
      <span>Group by</span>
      <select :value="groupValue" class="form-control" aria-label="Group by" @change="e.setGroup(selected($event))">
        <option v-for="g in GROUPS" :key="g.value" :value="g.value">{{ g.label }}</option>
      </select>
    </label>
    <!-- [VIEW-18] ADR 212's amendment, point 10: the groups' direction and where "No value" goes -->
    <div v-if="order" class="field">
      <span />
      <span class="group-order wrap-row">
        <select
          :value="order.dir"
          class="form-control"
          aria-label="Group order"
          @change="e.setGroupOrder({ dir: selected($event) as 'asc' | 'desc' })"
        >
          <option v-for="o in order.dirs" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
        <select
          :value="order.empty"
          class="form-control"
          :aria-label="order.emptyLabel"
          @change="e.setGroupOrder({ empty: selected($event) as 'first' | 'last' })"
        >
          <option v-for="o in order.empties" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </span>
    </div>
    <div class="field top">
      <span>Sort</span>
      <div class="sorts wrap-row">
        <span v-if="!sortFields.length" class="mute">Manual</span>
        <!-- [VIEW-20] ADR 203: by hand, the tasks at a set time today first -->
        <span v-if="!sortFields.length" class="times wrap-row">
          <label class="subtasks">
            <input
              type="checkbox"
              :checked="timesFirst !== undefined"
              @change="
                e.setTimesFirst(
                  takeCheckboxTap($event.target as HTMLInputElement, timesFirst !== undefined) ? 'asc' : undefined,
                )
              "
            />
            Times first
          </label>
          <select
            v-if="timesFirst"
            :value="timesFirst"
            class="form-control"
            aria-label="Times first order"
            @change="e.setTimesFirst(selected($event) as 'asc' | 'desc')"
          >
            <option value="asc">Earliest first</option>
            <option value="desc">Latest first</option>
          </select>
        </span>
        <span v-for="(sort, i) in sortFields" :key="i" class="sort">
          <select
            :value="sort.field"
            class="form-control"
            :aria-label="`Sort ${i + 1}`"
            @change="e.setSort(i, { field: selected($event) })"
          >
            <option v-for="f in SORT_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
          </select>
          <button
            type="button"
            class="form-control press-box"
            :aria-label="`Sort ${i + 1} direction`"
            @click="e.setSort(i, { dir: sort.dir === 'asc' ? 'desc' : 'asc' })"
          >
            {{ sort.dir === 'asc' ? '↑' : '↓' }}
          </button>
          <button
            type="button"
            class="bare-button press-box x"
            :aria-label="`Remove sort ${i + 1}`"
            @click="e.removeSort(i)"
          >
            <Icon name="close" size="xs" />
          </button>
        </span>
        <button type="button" class="text-button add-button press-box" @click="e.addSort(SORT_FIELDS)">+ Sort</button>
        <label v-if="sortFields.length" class="subtasks">
          <input
            type="checkbox"
            :checked="sortsSubtasks"
            @change="e.setSortsSubtasks(takeCheckboxTap($event.target as HTMLInputElement, sortsSubtasks))"
          />
          Sort subtasks too
        </label>
      </div>
    </div>
    <label class="field">
      <span>Hierarchy</span>
      <select
        :value="s.draft.hierarchy_mode"
        class="form-control"
        aria-label="Hierarchy"
        @change="e.setHierarchy(selected($event) as 'context' | 'flat')"
      >
        <option value="context">Matches in context</option>
        <option value="flat">Flat list</option>
      </select>
    </label>
    <!-- [VIEW-21] ADR 248: what the sidebar counts, each counting choice naming Someday -->
    <label class="field">
      <span>Count in sidebar</span>
      <select
        :value="countChoice"
        class="form-control"
        aria-label="Count in sidebar"
        @change="e.setCountChoice(selected($event) as CountChoice)"
      >
        <option value="off">Off</option>
        <option value="excluding">Excluding Someday</option>
        <option value="including">Including Someday</option>
      </select>
    </label>
    <!-- [VIEW-22] ADR 262: what a parent task's chip shows, its open subtasks or its progress -->
    <label class="field">
      <span>Parent shows</span>
      <select
        :value="belowChoice"
        class="form-control"
        aria-label="Parent shows"
        @change="e.setBelowChoice(selected($event) as BelowChoice)"
      >
        <option value="open">Open subtasks</option>
        <option value="progress">Progress (done of all)</option>
      </select>
    </label>
  </section>
</template>

<style scoped>
.label {
  margin-bottom: var(--space-3);
}

.mute {
  font-size: var(--text-note);
  color: var(--mute);
}

.field {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: var(--layout-field-min-h);
  font-size: var(--text-ui);
}

.field > span:first-child {
  width: var(--layout-label-w);
  flex-shrink: 0;
  color: var(--mute);
}

/* W3's sweep: a select narrows to its column, never widened past it by its longest option (a long property's name) */
.field select {
  min-width: 0;
}

/* [VIEW-18] point 10: the groups' order, two selects side by side under Group by, each narrowing as Group by does */
.group-order {
  min-width: 0;
}

/* A field whose control wraps onto more lines (Sort): the label sits beside the first line. The space after it is the
   editor's as it has looked (before R-158 it came from ViewEditor's header rule, `.top`, which this class shared). */
.field.top {
  align-items: flex-start;
  padding-top: var(--space-1);
  margin-bottom: var(--space-6);
}

.field.top > span:first-child {
  line-height: max(var(--field-h), var(--press-min)); /* level with the field beside it, a finger's under one (R-333) */
}

.subtasks {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--press-min); /* [UI-32] its checkbox pressed through its words, a finger's height under one */
  font-size: var(--text-note);
  color: var(--mute);
}

.times {
  align-items: center;
}

.sorts {
  align-items: center;
}

.sort {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.x {
  margin-left: auto;
  padding: var(--space-1);
}

/* [UI-87] In a narrow editor (the phone, an iPad upright: ViewEditor's `editor-main`), a field's control goes below its
   label; the same width as ViewEditor.vue's `.columns` (D88). */
@container editor-main (width < 720px) {
  .field {
    flex-wrap: wrap;
  }
}
</style>
