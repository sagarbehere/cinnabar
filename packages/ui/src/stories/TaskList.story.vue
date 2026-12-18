<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { DEFAULT_WORKDAYS, type OutlineItem } from '@cinnabar/core';
import TaskList from '../components/TaskList.vue';
import { buildRows, type ListRow, type RowData } from '../logic/rows';
import ThemePair from './ThemePair.vue';
import { largestText } from './text-size';
import { chips, phoneChips } from './sample';

const quick = {
  properties: [],
  tags: [],
  today: FIXTURE_TODAY,
  weekStart: 1,
  workdays: DEFAULT_WORKDAYS,
  timeFormat: '24h' as const,
};
/** [UI-94] ADR 184 decision 7: the phone's arrangement at the largest text size. */
const phoneAt24 = () => {
  document.documentElement.setAttribute('data-arrangement', 'phone');
  largestText();
};

const item = (id: string, depth: number, extra: Partial<OutlineItem> = {}): OutlineItem => ({
  id,
  depth,
  matched: true,
  dimmed: false,
  ...extra,
});
const rows: ListRow[] = [
  {
    kind: 'task',
    key: 'app',
    id: 'app',
    fold: 'app',
    depth: 0,
    item: item('app', 0, { matched: false, dimmed: true }),
    hasChildren: true,
    expanded: true,
  },
  {
    kind: 'task',
    key: 'spike',
    id: 'spike',
    fold: 'spike',
    depth: 1,
    item: item('spike', 1),
    hasChildren: true,
    expanded: true,
  },
  {
    kind: 'task',
    key: 'sql',
    id: 'sql',
    fold: 'sql',
    depth: 2,
    item: item('sql', 2),
    hasChildren: false,
    expanded: true,
  },
  {
    kind: 'task',
    key: 'fin',
    id: 'fin',
    fold: 'fin',
    depth: 0,
    item: item('fin', 0, { matched: false, dimmed: true }),
    hasChildren: true,
    expanded: true,
  },
  {
    kind: 'task',
    key: 'invoice',
    id: 'invoice',
    fold: 'invoice',
    depth: 1,
    item: item('invoice', 1),
    hasChildren: false,
    expanded: true,
  },
];
/** The rows' data, with the chips of the desktop's arrangement or ([UI-27]) the phone's. */
const dataWith = (c: typeof chips) =>
  new Map<string, RowData>([
    ['app', { title: 'Todo app', status: 'open', kind: 'task', chips: [] }],
    ['fin', { title: 'Finances', status: 'open', kind: 'task', chips: [] }],
    ['spike', { title: 'Evolu spike', status: 'open', kind: 'task', chips: c.spike }],
    ['sql', { title: 'Raw SQL WHERE through Kysely', status: 'open', kind: 'task', chips: c.sql }],
    ['invoice', { title: 'Send invoice', status: 'open', kind: 'task', chips: c.invoice }],
  ]);
const data = dataWith(chips);
/** [UI-43] [CMD-55] ADR 212's amendment (b): grouped by priority, P1 open with its count, P2 folded, "No value" open. */
const grouped: ListRow[] = [
  { kind: 'group', key: 'h:p1', title: 'P1', group: 'p1', count: 2, folded: false },
  {
    kind: 'task',
    key: 'spike@p1',
    id: 'spike',
    fold: 'spike',
    depth: 0,
    item: item('spike', 0),
    hasChildren: false,
    expanded: true,
  },
  {
    kind: 'task',
    key: 'sql@p1',
    id: 'sql',
    fold: 'sql',
    depth: 0,
    item: item('sql', 0),
    hasChildren: false,
    expanded: true,
  },
  { kind: 'group', key: 'h:p2', title: 'P2', group: 'p2', count: 3, folded: true },
  { kind: 'group', key: 'h:', title: 'No value', group: '', count: 1, folded: false },
  {
    kind: 'task',
    key: 'invoice@',
    id: 'invoice',
    fold: 'invoice',
    depth: 0,
    item: item('invoice', 0),
    hasChildren: false,
    expanded: true,
  },
];
const phoneData = dataWith(phoneChips);
/** [VIEW-20] Times first, as Today draws it: the "At a set time" section, each row's "↳" after its checkbox, then the rest under its heading. */
const timesFirst = buildRows(
  [
    item('invoice', 0, { timed: true, breadcrumbIds: ['fin'] }),
    item('sql', 0, { timed: true, breadcrumbIds: ['app', 'spike'] }),
    item('app', 0, { matched: false, dimmed: true }),
    item('spike', 1),
  ],
  {
    groupBy: { by: 'root' },
    collapsed: new Set(),
    titleOf: (id) => data.get(id)?.title ?? id,
    today: FIXTURE_TODAY,
  },
);
</script>

<template>
  <Story title="TaskList" group="list">
    <Variant title="grouped by top-level task">
      <ThemePair width="720px" height="380px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="rows"
            :data="data"
            :selection="['sql']"
            active-id="sql"
            :editing-id="null"
            :lingering="new Map()"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="re-nesting: placeholder, drop line, new parent">
      <ThemePair width="720px" height="380px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="rows"
            :data="data"
            :selection="['invoice']"
            :active-id="null"
            :editing-id="null"
            :lingering="new Map()"
            :drag="{ rows: new Set(['invoice']), line: { index: 3, depth: 3 }, newParentId: 'sql' }"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="empty">
      <ThemePair width="720px" height="140px"
        ><TaskList
          :quick="quick"
          label="Inbox"
          :rows="[]"
          :data="new Map()"
          :selection="[]"
          :active-id="null"
          :editing-id="null"
          :lingering="new Map()"
      /></ThemePair>
    </Variant>
    <!-- [UI-52] Creating a subtask of "Raw SQL WHERE…": the entry row under it, one level in. -->
    <Variant title="entry row for a new subtask">
      <ThemePair width="720px" height="380px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="rows"
            :data="data"
            :selection="['sql']"
            :active-id="null"
            :editing-id="null"
            :lingering="new Map()"
            :entry="{ anchorKey: 'sql', depth: 3, placeholder: 'New subtask' }"
          />
        </div>
      </ThemePair>
    </Variant>
    <!-- [UI-94] [UI-32] At 24px, 390px wide: titles wrap or truncate as they do at any size, and nothing is cut ([UI-56]). -->
    <Variant title="the phone at 24px, 390px wide" :setup-app="phoneAt24">
      <ThemePair width="390px" height="420px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="rows"
            :data="phoneData"
            :selection="['sql']"
            active-id="sql"
            :editing-id="null"
            :lingering="new Map()"
          />
        </div>
      </ThemePair>
    </Variant>
    <!-- [UI-95] R-313: the view's rows not read yet: no *Nothing here.* -->
    <Variant title="empty while its rows load">
      <ThemePair width="720px" height="140px"
        ><TaskList
          :quick="quick"
          label="Inbox"
          :rows="[]"
          :data="new Map()"
          :selection="[]"
          :active-id="null"
          :editing-id="null"
          :lingering="new Map()"
          pending
      /></ThemePair>
    </Variant>
    <Variant title="grouped by priority, P2 folded">
      <ThemePair width="720px" height="320px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="grouped"
            :data="data"
            :selection="['sql']"
            active-id="sql@p1"
            :editing-id="null"
            :lingering="new Map()"
          />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="times first: “At a set time”, then “Any time”">
      <ThemePair width="720px" height="300px">
        <div style="display: flex; flex-direction: column; height: 100%">
          <TaskList
            :quick="quick"
            label="Today"
            :rows="timesFirst"
            :data="data"
            :selection="[]"
            :active-id="null"
            :editing-id="null"
            :lingering="new Map()"
          />
        </div>
      </ThemePair>
    </Variant>
  </Story>
</template>
