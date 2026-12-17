<script setup lang="ts">
import { chipDefaultNote, keepWords, notifyWords, DEFAULT_WORKDAYS } from '@cinnabar/core';
import { asPropId, asPropKey, CHIP_FIELDS } from '@cinnabar/filter';
import PropertySettings from '../components/PropertySettings.vue';
import type { EditableProperty, SettingsViewGroup } from '../logic/screens';
import SettingsScreen from '../components/SettingsScreen.vue';
import type { SettingsTag } from '../components/TagSettings.vue';
import ThemePair from './ThemePair.vue';
import { storyKey } from './menu-items';
import { OWNER_ID, SYNC_LOST, SYNC_PAUSED, SYNC_SYNCED } from './sample';

// [PROP-13] Two views choose their own chips.
/** The built-in chips' boxes as a new account has them (ADR 190, ADR 201): Notes, Due date and Deadline ticked, Do date not. */
const CHIP_DEFAULTS = Object.fromEntries(CHIP_FIELDS.map((f) => [f.name, f.chip.byDefault]));
const note = (name: string, on: boolean) => chipDefaultNote({ name, show_as_chip: on }, ['Deep work', 'Errands']);
const properties: EditableProperty[] = [
  {
    id: asPropId('p'),
    key: asPropKey('priority'),
    name: 'Priority',
    type: 'select',
    show_as_chip: true,
    chipNote: note('Priority', true),
    inherited: false,
    setWithP: true,
    options: [
      { id: 'p1', label: 'P1', color: 'red' },
      { id: 'p2', label: 'P2', color: 'star' },
      { id: 'p3', label: 'P3', color: 'acc' },
    ],
  },
  {
    id: asPropId('e'),
    key: asPropKey('estimate'),
    name: 'Estimate',
    type: 'duration',
    show_as_chip: true,
    chipNote: note('Estimate', true),
    inherited: false,
    setWithP: false,
    options: [],
  },
  {
    id: asPropId('w'),
    key: asPropKey('waiting_on'),
    name: 'Waiting on',
    type: 'text',
    show_as_chip: false,
    chipNote: note('Waiting on', false),
    inherited: true,
    setWithP: false,
    options: [],
  },
];
const usage = { tasks: 7, views: ['This week'], optionCounts: { p1: 4, p2: 2, p3: 0 } };
const views: SettingsViewGroup[] = [
  {
    id: 'g1',
    name: 'Projects',
    jumps: `${storyKey('view.jump.8')}`,
    moves: { up: false, down: true },
    views: [
      {
        id: 'a',
        name: 'Todo app',
        summary: 'open · under:"Todo app"',
        builtin: false,
        icon: 'project',
        known: false,
        pinned: true,
        key: storyKey('view.jump.8'),
        group: 'Projects',
        moves: { up: false, down: true },
      },
      {
        id: 'b',
        name: 'Garden',
        summary: 'open · under:"Garden"',
        builtin: false,
        icon: 'garden',
        known: false,
        pinned: false,
        group: 'Projects',
        moves: { up: true, down: false },
      },
    ],
  },
  { id: 'g2', name: 'Someday projects', moves: { up: true, down: false }, views: [] },
  {
    id: null,
    name: 'Saved views',
    moves: { up: false, down: false },
    views: [
      {
        id: 'c',
        name: 'Deadlines ≤ 7 days',
        summary: 'open · deadline within next 7d',
        builtin: false,
        icon: 'filter',
        known: false,
        pinned: true,
        key: storyKey('view.jump.9'),
        group: 'Saved views',
        moves: { up: false, down: false },
      },
    ],
  },
  {
    id: null,
    name: 'Built-in',
    builtin: true,
    moves: { up: false, down: false },
    views: [
      {
        id: 'i',
        name: 'Inbox',
        summary: 'open · inbox · no do · no tags · !someday',
        builtin: true,
        icon: 'inbox',
        known: true,
        pinned: true,
        key: storyKey('view.jump.1'),
        moves: { up: false, down: true },
      },
      {
        id: 't',
        name: 'Today',
        summary: 'open · (do ≤ today | due ≤ today | deadline ≤ today) · by top-level task',
        builtin: true,
        icon: 'star',
        known: true,
        pinned: true,
        key: storyKey('view.jump.2'),
        moves: { up: true, down: true },
      },
      {
        id: 'u',
        name: 'Upcoming',
        summary: 'open · do > today · by do date',
        builtin: true,
        icon: 'calendar',
        known: true,
        pinned: true,
        key: storyKey('view.jump.3'),
        moves: { up: true, down: true },
      },
      {
        id: 'l',
        name: 'Logbook',
        summary: 'done',
        builtin: true,
        icon: 'check',
        known: true,
        pinned: false,
        moves: { up: false, down: false },
      },
    ],
  },
];
/** [UI-87] The phone's arrangement: its sizes, and Settings one screen at a time. */
const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');
const tags: SettingsTag[] = [
  { tag: 'admin', tasks: 6, done: 2 },
  { tag: 'calls', tasks: 3, done: 0 },
  { tag: 'deep-work', tasks: 2, done: 0 },
  { tag: 'errands', tasks: 11, done: 7 },
  { tag: 'vps', tasks: 4, done: 1 },
];
</script>

<template>
  <Story title="SettingsScreen" group="settings">
    <Variant title="general">
      <ThemePair width="900px" height="760px">
        <SettingsScreen
          section="general"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          home-time-zone="Asia/Kolkata"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        />
      </ThemePair>
    </Variant>
    <Variant title="general, a name refused">
      <ThemePair width="900px" height="620px">
        <SettingsScreen
          section="general"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          device-error="“repair” is kept for the app’s own changes."
        />
      </ThemePair>
    </Variant>
    <Variant title="properties">
      <ThemePair width="1200px" height="820px">
        <SettingsScreen
          section="properties"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        >
          <template #properties>
            <PropertySettings
              :properties="properties"
              :selected-id="asPropId('p')"
              :usage="usage"
              :preview="null"
              :builtin-chips="CHIP_DEFAULTS"
              :builtin-inherited="{ inbox: true, someday: true, do_date: false, due_date: true, deadline: true }"
            />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <Variant title="property type change preview">
      <ThemePair width="1200px" height="820px">
        <SettingsScreen
          section="properties"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        >
          <template #properties>
            <PropertySettings
              :properties="properties"
              :selected-id="asPropId('w')"
              :usage="{ tasks: 3, views: [], optionCounts: {} }"
              :preview="{ type: 'number', values: 3, failures: 2, safe: false, rawSql: null, grouped: null }"
              :builtin-chips="CHIP_DEFAULTS"
            />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <Variant title="data">
      <ThemePair width="900px" height="480px">
        <SettingsScreen
          section="data"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        />
      </ThemePair>
    </Variant>
    <Variant title="sync: off">
      <ThemePair width="900px" height="360px">
        <SettingsScreen
          section="sync"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :relay="null"
        />
      </ThemePair>
    </Variant>
    <Variant title="sync: through a relay">
      <ThemePair width="900px" height="740px">
        <SettingsScreen
          section="sync"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          relay="wss://sync.example.com"
          :sync="SYNC_SYNCED"
          :account-id="OWNER_ID"
        />
      </ThemePair>
    </Variant>
    <Variant title="sync: the relay out of reach">
      <ThemePair width="900px" height="780px">
        <SettingsScreen
          section="sync"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          relay="wss://sync.example.com"
          :sync="SYNC_LOST"
          :account-id="OWNER_ID"
        />
      </ThemePair>
    </Variant>
    <Variant title="sync: paused">
      <ThemePair width="900px" height="740px">
        <SettingsScreen
          section="sync"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          relay="wss://sync.example.com"
          :sync="SYNC_PAUSED"
          :account-id="OWNER_ID"
          paused
        />
      </ThemePair>
    </Variant>
    <Variant title="views: one of yours selected">
      <ThemePair width="1100px" height="900px">
        <SettingsScreen
          section="views"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :views="views"
          selected-views-item="a"
        />
      </ThemePair>
    </Variant>
    <Variant title="views: a built-in view selected">
      <ThemePair width="1100px" height="900px">
        <SettingsScreen
          section="views"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :views="views"
          selected-views-item="t"
        />
      </ThemePair>
    </Variant>
    <Variant title="tags: one selected, mentioned by views">
      <ThemePair width="1100px" height="720px">
        <SettingsScreen
          section="tags"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :tags="tags"
          selected-tag="errands"
          :tag-views="['Errands', 'This weekend']"
          :tag-error="null"
        />
      </ThemePair>
    </Variant>
    <Variant title="tags: rename refused">
      <ThemePair width="1100px" height="720px">
        <SettingsScreen
          section="tags"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :tags="tags"
          selected-tag="deep-work"
          :tag-views="[]"
          tag-error="A tag can’t contain a space."
        />
      </ThemePair>
    </Variant>
    <Variant title="tags: none yet">
      <ThemePair width="900px" height="420px">
        <SettingsScreen
          section="tags"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :tags="[]"
          :selected-tag="null"
          :tag-views="[]"
          :tag-error="null"
        />
      </ThemePair>
    </Variant>
    <!-- [UI-40] In a browser: each state of keeping the data (ADR 148). -->
    <Variant
      v-for="state in ['unprotected', 'protected', 'refused'] as const"
      :key="state"
      :title="`data, in a browser: ${state}`"
    >
      <ThemePair width="900px" height="720px">
        <SettingsScreen
          section="data"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :keep="keepWords(state, true)"
        />
      </ThemePair>
    </Variant>
    <!-- [UI-87] D74: on the phone, its sections, then a section, then a list's item over its list -->
    <Variant title="the phone: its sections, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="520px">
        <SettingsScreen
          section="general"
          phone-screen="sections"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
        />
      </ThemePair>
    </Variant>
    <Variant title="the phone: a property's panel, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="900px">
        <SettingsScreen
          section="properties"
          phone-screen="panel"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
        >
          <template #properties>
            <PropertySettings
              :properties="properties"
              :selected-id="asPropId('p')"
              :usage="usage"
              :preview="null"
              :builtin-chips="CHIP_DEFAULTS"
              :builtin-inherited="{ inbox: true, someday: true, do_date: false, due_date: true, deadline: true }"
            />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <!-- B-97 (review note F5 of 51c6f6e): the phone's other sections and panels, each as the phone draws it -->
    <Variant title="the phone: Data, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="600px"
        ><SettingsScreen
          section="data"
          phone-screen="section"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
      /></ThemePair>
    </Variant>
    <Variant title="the phone: Sync through a relay, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="800px"
        ><SettingsScreen
          section="sync"
          phone-screen="section"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
          relay="wss://sync.example.com"
          :sync="SYNC_SYNCED"
          :account-id="OWNER_ID"
      /></ThemePair>
    </Variant>
    <Variant title="the phone: Tags' list, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="600px"
        ><SettingsScreen
          section="tags"
          phone-screen="section"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
          :tags="tags"
          :selected-tag="null"
          :tag-views="[]"
          :tag-error="null"
      /></ThemePair>
    </Variant>
    <Variant title="the phone: a tag's panel, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="600px"
        ><SettingsScreen
          section="tags"
          phone-screen="panel"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
          :tags="tags"
          selected-tag="errands"
          :tag-views="['Errands', 'This weekend']"
          :tag-error="null"
      /></ThemePair>
    </Variant>
    <Variant title="the phone: a view's panel, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="600px"
        ><SettingsScreen
          section="views"
          phone-screen="panel"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
          :views="views"
          selected-views-item="a"
      /></ThemePair>
    </Variant>
    <Variant title="notifications: the Mac app, on">
      <ThemePair width="900px" height="520px">
        <SettingsScreen
          section="notifications"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="{ state: 'on', switchOn: true, full: false, morning: true, words: notifyWords('macOS') }"
          theme="system"
          :text-size="17"
          device-name="Mac"
        />
      </ThemePair>
    </Variant>
    <Variant title="notifications: refused by macOS, 12-hour">
      <ThemePair width="900px" height="510px">
        <SettingsScreen
          section="notifications"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="12h"
          morning-time="07:30"
          :home-time-zone="null"
          :notify="{ state: 'refused', switchOn: true, full: false, morning: true, words: notifyWords('macOS') }"
          theme="system"
          :text-size="17"
          device-name="Mac"
        />
      </ThemePair>
    </Variant>
    <Variant title="notifications: in a browser">
      <ThemePair width="900px" height="370px">
        <SettingsScreen
          section="notifications"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        />
      </ThemePair>
    </Variant>
    <Variant title="properties: a built-in field selected (ADR 206)">
      <ThemePair width="1200px" height="820px">
        <SettingsScreen
          section="properties"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
        >
          <template #properties>
            <PropertySettings
              :properties="properties"
              :selected-id="null"
              selected-builtin="due_date"
              :usage="null"
              :preview="null"
              :builtin-chips="CHIP_DEFAULTS"
              :builtin-inherited="{ inbox: true, someday: true, do_date: false, due_date: true, deadline: true }"
              :builtin-chip-notes="{
                due_date:
                  'Due date appears as a chip on tasks in every view. (A view can choose its own chips in its editor.)',
              }"
            />
          </template>
        </SettingsScreen>
      </ThemePair>
    </Variant>
    <Variant title="views: a sidebar group selected (ADR 218)">
      <ThemePair width="1100px" height="900px">
        <SettingsScreen
          section="views"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :views="views"
          selected-views-item="g1"
        />
      </ThemePair>
    </Variant>
    <Variant title="views: an empty sidebar group, its name refused (ADR 218)">
      <ThemePair width="1100px" height="900px">
        <SettingsScreen
          section="views"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :views="views"
          selected-views-item="g2"
          group-error="A group needs a name."
        />
      </ThemePair>
    </Variant>
    <Variant title="general, the Mac app's release build">
      <ThemePair width="900px" height="940px">
        <SettingsScreen
          section="general"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          home-time-zone="Asia/Kolkata"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="Mac"
          :mac-updates="true"
        />
      </ThemePair>
    </Variant>
    <Variant title="the phone: General, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="1000px"
        ><SettingsScreen
          section="general"
          phone-screen="section"
          :mac-updates="null"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          home-time-zone="Asia/Kolkata"
          :notify="null"
          theme="system"
          :text-size="17"
          device-name="iPhone"
      /></ThemePair>
    </Variant>
    <Variant title="the phone: Notifications, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="600px"
        ><SettingsScreen
          section="notifications"
          phone-screen="section"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          morning-time="09:00"
          :home-time-zone="null"
          :notify="{ state: 'on', switchOn: true, full: false, morning: true, words: notifyWords('iOS') }"
          theme="system"
          :text-size="17"
          device-name="iPhone"
      /></ThemePair>
    </Variant>
  </Story>
</template>
