<script setup lang="ts">
import { DEFAULT_WORKDAYS } from '@cinnabar/core';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import TaskRow from '../components/TaskRow.vue';
import { LINGER_MS } from '../logic/timing';
import ThemePair from './ThemePair.vue';
import { chips, phoneChips } from './sample';

/** [UI-70] The edited task's own values, and their tints after its title. */
const own = {
  values: { tags: ['admin'], do_date: FIXTURE_TODAY, due_date: '2026-09-30', props: {} },
  inherited: {},
  zones: {},
  noRepeat: false,
  id: 'story-task',
  parent: { inbox: false, someday: false },
  tints: [
    { id: 'tag:admin', field: 'tags', label: '#admin', name: 'Tags', value: 'admin' },
    { id: 'do_date', field: 'do_date', label: 'Sun 27 Sep', name: 'Do date', value: FIXTURE_TODAY },
    { id: 'due_date', field: 'due_date', label: 'due Wed 30 Sep', name: 'Due date', value: '2026-09-30' },
  ],
};
const quick = {
  properties: [],
  tags: ['admin'],
  today: FIXTURE_TODAY,
  weekStart: 1,
  workdays: DEFAULT_WORKDAYS,
  timeFormat: '24h' as const,
};
const base = {
  kind: 'task' as const,
  chips: [],
  hasChildren: false,
  expanded: true,
  selected: false,
  active: false,
  editing: false,
  dimmed: false,
  depth: 0,
  status: 'open' as const,
};
</script>

<template>
  <Story title="TaskRow" group="rows">
    <Variant title="parent with chips">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="a"
            row-key="a"
            title="Evolu spike"
            :chips="chips.spike"
            :has-children="true"
          /></div
      ></ThemePair>
    </Variant>
    <Variant title="selected and focused, nested">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="b"
            row-key="b"
            title="Raw SQL WHERE through Kysely"
            :depth="1"
            :chips="chips.sql"
            :selected="true"
            :active="true"
          /></div
      ></ThemePair>
    </Variant>
    <Variant title="done">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow v-bind="base" id="c" row-key="c" title="Vue composable wrapper" status="done" :depth="1" /></div
      ></ThemePair>
    </Variant>
    <Variant title="dimmed context ancestor">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow v-bind="base" id="d" row-key="d" title="Todo app" :dimmed="true" :has-children="true" /></div
      ></ThemePair>
    </Variant>
    <Variant title="overdue">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow v-bind="base" id="e" row-key="e" title="Send invoice" :chips="chips.invoice" /></div
      ></ThemePair>
    </Variant>
    <Variant title="editing the title">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="f"
            row-key="f"
            title="Pay property tax"
            :editing="true"
            :own="own"
            :quick="quick"
          /></div
      ></ThemePair>
    </Variant>
    <Variant title="new task that belongs elsewhere">
      <ThemePair width="720px">
        <div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="h"
            row-key="h"
            title="Dentist appointment"
            :linger="{ destination: 'Upcoming · Tue 29 Sep', startedAt: null, durationMs: LINGER_MS }"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="flat view: subtask with a parent hint">
      <ThemePair width="720px"
        ><div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="i"
            row-key="i"
            title="Send invoice"
            parent-title="Finances"
            :chips="chips.invoice"
          /></div
      ></ThemePair>
    </Variant>
    <Variant title="long title wraps [UI-56]">
      <ThemePair width="720px">
        <div style="container: list / inline-size">
          <TaskRow
            v-bind="base"
            id="j"
            row-key="j"
            title="Call the electrician about the inverter and ask whether the warranty covers the fan that started rattling after the storm"
            :depth="1"
            :chips="chips.sql"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="reminders: open, dismissed, beside a task and a context row [UI-123]">
      <ThemePair width="720px">
        <div style="container: list / inline-size">
          <TaskRow v-bind="base" id="n" row-key="n" title="Family" :dimmed="true" :has-children="true" />
          <TaskRow v-bind="base" id="o" row-key="o" title="Call electrician about the inverter" :depth="1" />
          <TaskRow v-bind="base" id="p" row-key="p" title="Dentist appointment" kind="reminder" :depth="1" />
          <TaskRow v-bind="base" id="q" row-key="q" title="Mum’s birthday" kind="reminder" status="done" :depth="1" />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="repeating, can't be read, a done occurrence [UI-103]">
      <ThemePair width="720px">
        <div style="container: list / inline-size">
          <TaskRow v-bind="base" id="k" row-key="k" title="Water plants" :chips="chips.repeating" />
          <TaskRow v-bind="base" id="l" row-key="l" title="Old import" :chips="chips.unreadable" />
          <TaskRow v-bind="base" id="m" row-key="m" title="Water plants" status="done" :chips="chips.occurrence" />
        </div>
      </ThemePair>
    </Variant>
    <!-- [UI-10] [VIEW-22] ADR 262: a view whose parents show progress, the render's tree: "2/7" with a bar; "0/3" before
      anything is done, "9/9" full; a selected row; a long title beside "12/40" in a narrow list keeps it on the title's line. -->
    <Variant title="progress on a parent [UI-10]">
      <ThemePair width="720px">
        <div style="container: list / inline-size">
          <TaskRow v-bind="base" id="r" row-key="r" title="Health" :chips="chips.area" :has-children="true" />
          <TaskRow
            v-bind="base"
            id="s"
            row-key="s"
            title="Run a half marathon"
            :depth="1"
            :chips="chips.goal"
            :has-children="true"
          />
          <TaskRow
            v-bind="base"
            id="t"
            row-key="t"
            title="Training plan"
            :depth="2"
            :chips="chips.project"
            :has-children="true"
            :selected="true"
            :active="true"
          />
          <TaskRow v-bind="base" id="u" row-key="u" title="Home" :chips="chips.notStarted" :has-children="true" />
          <TaskRow v-bind="base" id="v" row-key="v" title="Move house" :chips="chips.finished" :has-children="true" />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="progress on a parent, the phone [UI-10] [UI-56]">
      <ThemePair width="390px">
        <div style="container: list / inline-size">
          <TaskRow v-bind="base" id="w" row-key="w" title="Health" :chips="phoneChips.area" :has-children="true" />
          <TaskRow
            v-bind="base"
            id="x"
            row-key="x"
            title="Renovate the kitchen before the family visits in the spring"
            :chips="phoneChips.large"
            :has-children="true"
          />
        </div>
      </ThemePair>
    </Variant>
  </Story>
</template>
