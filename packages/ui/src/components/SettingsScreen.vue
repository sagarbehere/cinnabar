<script setup lang="ts">
// Settings: General ([UI-22]), Notifications ([UI-106], [UI-107]), Views ([UI-58]), Properties ([PROP-03], [PROP-04]), Tags ([UI-65]), Data (export/import, erasing: [UI-93]) and Sync ([UI-23], [UI-77]). Only
// preferences: Help and the Trash have their own screens (ADR 033). On the phone ([UI-87], D74) its screens stack: the
// list of sections, a section, and a list's item over its list, each with "‹" (`app.back`) at the top left.
import {
  DEVICE_NAME_KEYS,
  type Weekdays,
  type notifyWords,
  SYNC_SETTINGS_KEYS,
  TIME_FORMATS,
  type KeepWords,
  type NotifyState,
  type SyncShown,
  type TimeFormat,
  weekRows,
} from '@cinnabar/core';
import { WEEKDAY_NAMES } from '@cinnabar/filter';
import { computed, nextTick, provide, ref, watch } from 'vue';
import { useDraft } from '../logic/draft';
import { useCommand } from '../logic/key-hints';
import { bindKeys, useFieldKeys, useKeymap } from '../logic/keymap';
import { useStackFocus } from '../logic/stack-focus';
import { THEME_CHOICES, type ThemePreference } from '../logic/theme';
import { textSizeText } from '../logic/text-size';
import { zoneName } from '../logic/time-zones';
import { SETTINGS_PART, type SettingsPart } from '../logic/settings-part';
import PhoneScreenList from './PhoneScreenList.vue';
import PhoneScreenTop from './PhoneScreenTop.vue';
import TabbedScreenTop from './TabbedScreenTop.vue';
import CommandButton from './CommandButton.vue';
import CommandSwitch from './CommandSwitch.vue';
import ThisDevice from './ThisDevice.vue';
import { THIS_DEVICE_DESCRIPTION } from '../logic/this-device';
import DataSettings from './DataSettings.vue';
import NotificationSettings from './NotificationSettings.vue';
import SyncSettings from './SyncSettings.vue';
import TagSettings, { type SettingsTag } from './TagSettings.vue';
import ViewSettings from './ViewSettings.vue';
import {
  SETTINGS_SECTIONS,
  settingsScreensUnder,
  settingsScreenUnder,
  type SettingsPhoneScreen,
  type SettingsSection,
  type SettingsViewGroup,
} from '../logic/screens';

/** [UI-98] The time format's choices as Settings names them. */
const TIME_FORMAT_NAMES: Record<TimeFormat, string> = { '24h': '24-hour', '12h': '12-hour' };

const props = defineProps<{
  section: SettingsSection;
  /** [UI-87] On the phone, which of its screens is on top; null on the desktop, which shows the tabs and a section. */
  phoneScreen?: SettingsPhoneScreen | null | undefined;
  weekStart: number;
  /** [DATA-62] The Workdays, on every device. */
  workdays: Weekdays;
  /** [UI-98] Times shown 24- or 12-hour, on every device. */
  timeFormat: TimeFormat;
  /** [UI-106] The morning summary's time, `HH:MM`, on every device. */
  morningTime: string;
  /** [DATA-42] The home time zone, on every device; null while none is set. */
  homeTimeZone: string | null;
  /** [UI-106] This device's notifications: the switch, what the OS says, its words naming that OS, whether the plan is full; null in a browser ([UI-107]). */
  notify: {
    state: NotifyState;
    switchOn: boolean;
    full: boolean;
    /** [UI-106] ADR 225: this device's *Morning summary* switch. */
    morning: boolean;
    words: ReturnType<typeof notifyWords>;
  } | null;
  /** [UI-106] ADR 208: iOS's background wakes, on this device. */
  backgroundWakes?: boolean;
  theme: ThemePreference;
  /** [UI-81] ADR 254 decision 5: the Mac app's *Check for updates* on this device; null where the app checks for none (any but the Mac's release build). */
  macUpdates?: boolean | null | undefined;
  /** [UI-94] This device's text size, in pixels. */
  textSize: number;
  /** [UI-22] This device's name, why a typed one wasn't kept, and a request to focus its field ([CMD-48]): each new value but 0 focuses it. */
  deviceName: string;
  deviceError?: string | null | undefined;
  deviceFocus?: number | undefined;
  views?: SettingsViewGroup[] | undefined;
  /** [UI-58] The item selected in the Views section: a view or a sidebar group. */
  selectedViewsItem?: string | null | undefined;
  /** [UI-58] [DATA-44] A group name refused, and a request to focus a group's name field (ADR 218). */
  groupError?: string | null | undefined;
  groupFocus?: { id: string | null; n: number } | undefined;
  /** [UI-65] Settings → Tags. */
  tags?: readonly SettingsTag[] | undefined;
  selectedTag?: string | null | undefined;
  tagViews?: readonly string[] | undefined;
  tagError?: string | null | undefined;
  /** [UI-23] [SYNC-19] Settings → Sync: this device's relay; null, local-only. */
  relay?: string | null | undefined;
  /** [UI-77] While it syncs: its status, as core words it ([UI-76]), and this account's id, the relay's owner id. */
  sync?: SyncShown | undefined;
  accountId?: string | undefined;
  /** [UI-78] Sync is paused on this device. */
  paused?: boolean | undefined;
  /** [UI-40] In a browser: whether it keeps the data, as core words it (ADR 148); absent in a native app. */
  keep?: KeepWords | null | undefined;
}>();
const emit = defineEmits<{
  section: [section: SettingsSection];
  'device-name': [name: string];
  'device-name-reset': [];
  'views-select': [id: string];
  'group-rename': [id: string, name: string];
  'group-create': [name: string];
  'group-focused': [];
  'views-move': [dir: 'up' | 'down'];
  'tag-select': [tag: string];
  'tag-rename': [from: string, to: string, merge: boolean];
  /** [UI-77] *Copy* beside the owner id, or its key (`SYNC_SETTINGS_KEYS`). */
  'copy-owner-id': [];
}>();

/** [UI-87] The open section's name, the phone's title for it and for "‹" over its items. */
const sectionName = computed(() => SETTINGS_SECTIONS.find(([k]) => k === props.section)?.[1]);
/** [UI-22] [DATA-62] The Workdays row: the week's days from its start, each with whether it is one. */
const week = computed(() =>
  weekRows(props.weekStart).map((day) => ({ ...day, on: props.workdays.includes(day.code) })),
);
/** [UI-87] R-279: what each phone screen draws of a list and its panel (the desktop draws both), and its title (an item's is its panel's own). */
const PHONE_PART: Record<SettingsPhoneScreen, SettingsPart> = { sections: 'both', section: 'list', panel: 'panel' };
const phoneTitles = computed<Record<SettingsPhoneScreen, string | undefined>>(() => ({
  sections: 'Settings',
  section: sectionName.value,
  panel: undefined,
}));
const phoneTitle = (s: SettingsPhoneScreen) => phoneTitles.value[s];
/** The screen under the one shown: "‹" names it. */
const under = computed(() => (props.phoneScreen ? settingsScreenUnder(props.phoneScreen) : undefined));
provide(SETTINGS_PART, () => (props.phoneScreen ? PHONE_PART[props.phoneScreen] : 'both'));

/**
 * [UI-87] R-276: a Settings screen coming up on the phone takes the focus, so the keys and a screen reader go on from it:
 * a deeper one at its "‹", before its contents; going back, at what it showed (the item, or the section).
 */
const backControl = ref<{ focus: () => void }>();
const sectionList = ref<{ focus: (section: SettingsSection) => void }>();
useStackFocus({
  screen: () => props.phoneScreen,
  under: settingsScreensUnder,
  deeper: () => backControl.value?.focus(),
  // back to a section's list, its `SettingsList` focuses the item; back to the sections, the section row here
  back: (now) => (now === 'sections' ? sectionList.value?.focus(props.section) : undefined),
});

// ADR 164: the selects run their commands with what was chosen.
const { run } = useCommand();

// [UI-77] Its key (Mod+C) copies the owner id on Settings → Sync, while no text is selected (`bindKeys` gives way to one, which copies itself).
// The copy starts in the key's own handler: a browser allows it only while the key or click is being handled.
useKeymap(
  {
    layer: 'screen',
    run: bindKeys(SYNC_SETTINGS_KEYS, {
      copyOwnerId: () => () => emit('copy-owner-id'),
    }),
  },
  () => props.section === 'sync' && Boolean(props.relay),
);

// [UI-22] [UI-53] The name's draft follows the saved name, except while it is being typed, when a saved name
// that says the same (the typed one, trimmed) still replaces it (`useDraft`, R-79).
const nameField = ref<HTMLInputElement | null>(null);
const nameDraft = useDraft({
  source: () => props.deviceName,
  save: (text) => {
    if (text !== props.deviceName) emit('device-name', text);
  },
  sameText: (typed, stored) => typed.trim() === stored,
});
// [CMD-48] The name field's keys (ADR 102): Enter keeps the name, Esc puts back the saved one.
useFieldKeys(
  'field',
  () => nameField.value,
  bindKeys(DEVICE_NAME_KEYS, { keep: () => nameDraft.save, putBack: () => resetName }),
);
watch(
  () => props.deviceFocus,
  async (request) => {
    if (!request) return;
    await nextTick();
    nameField.value?.focus();
    nameField.value?.select();
  },
  { immediate: true },
);
/** `Esc` puts back the saved name; with nothing to put back, it goes on and closes Settings as anywhere else ([CMD-28]). */
function resetName() {
  if (nameDraft.text.value === props.deviceName && !props.deviceError) return false;
  nameDraft.reset();
  emit('device-name-reset');
}
/** The theme menu's choice, read back through its choices (no cast). */
function onTheme(e: Event) {
  const value = (e.target as HTMLSelectElement).value;
  const choice = THEME_CHOICES.find((c) => c.value === value); // the menu offers only these
  if (choice) run('settings.setTheme', { args: { theme: choice.value } });
}
</script>

<template>
  <div class="settings" role="region" aria-label="Settings" data-wide>
    <PhoneScreenTop
      v-if="phoneScreen"
      ref="backControl"
      :under="under && phoneTitle(under)"
      :title="phoneTitle(phoneScreen)"
    />
    <!-- [UI-64] Always "Settings", with the tabs on their own line: they never move. -->
    <TabbedScreenTop
      v-else
      title="Settings"
      close-label="Close settings"
      tabs-label="Settings sections"
      :tabs="SETTINGS_SECTIONS"
      :current="section"
      @select="(k) => emit('section', k)"
    />

    <PhoneScreenList
      v-if="phoneScreen === 'sections'"
      ref="sectionList"
      label="Settings sections"
      :rows="SETTINGS_SECTIONS"
      @open="(k) => emit('section', k)"
    />

    <div v-else class="body" :class="{ phone: phoneScreen }">
      <slot v-if="section === 'properties'" name="properties" />

      <div v-else-if="section === 'general'" class="panel">
        <ThisDevice sentence />
        <label class="row">
          <span>Week starts on</span>
          <select
            class="form-control"
            :value="weekStart"
            aria-label="Week starts on"
            @change="
              run('settings.setWeekStart', { args: { day: Number(($event.target as HTMLSelectElement).value) } })
            "
          >
            <option v-for="(d, i) in WEEKDAY_NAMES" :key="d" :value="i + 1">{{ d }}</option>
          </select>
        </label>
        <p class="note">Used by “this week”, “next week” and friends.</p>
        <!-- [UI-22] [DATA-62] ADR 210: each day its own row, so a click changes that day alone -->
        <div class="row">
          <span id="workdays-label">Workdays</span>
          <span class="wrap-row" role="group" aria-labelledby="workdays-label">
            <button
              v-for="d in week"
              :key="d.code"
              type="button"
              class="day-toggle"
              :aria-label="d.name"
              :aria-pressed="d.on ? 'true' : 'false'"
              :data-state="d.on ? 'on' : 'off'"
              @click="run('settings.setWorkday', { args: { day: d.code, workday: !d.on } })"
            >
              {{ d.name.slice(0, 3) }}
            </button>
          </span>
        </div>
        <p class="note">Used by repeats on a workday.</p>
        <label class="row">
          <span>Time format</span>
          <select
            class="form-control"
            :value="timeFormat"
            aria-label="Time format"
            @change="
              run('settings.setTimeFormat', {
                args: { format: ($event.target as HTMLSelectElement).value as TimeFormat },
              })
            "
          >
            <option v-for="f in TIME_FORMATS" :key="f" :value="f">{{ TIME_FORMAT_NAMES[f] }}</option>
          </select>
        </label>
        <div class="row">
          <span>Home time zone</span>
          <span class="value">
            <span>{{ homeTimeZone === null ? 'Not set' : zoneName(homeTimeZone) }}</span>
            <!-- [DATA-42] ADR 128 decision 6: the zones' picker, this device's first, as the palette's command opens it -->
            <CommandButton v-slot="{ label }" command="settings.setHomeTimeZone" class="button">{{
              label
            }}</CommandButton>
          </span>
        </div>
        <p class="note">The zone an AI agent uses for “today”. Each device’s own Today follows its own clock.</p>
        <label class="row">
          <span class="device-label">Theme <ThisDevice /></span>
          <select
            class="form-control"
            :value="theme"
            aria-label="Theme"
            :aria-description="THIS_DEVICE_DESCRIPTION"
            @change="onTheme"
          >
            <option v-for="c in THEME_CHOICES" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
        </label>
        <div class="row">
          <span class="device-label">Text size <ThisDevice /></span>
          <span class="value">
            <span class="text-size">{{ textSizeText(textSize) }}</span>
            <!-- [UI-94] [CMD-54] the panel, with its slider -->
            <CommandButton command="settings.textSize" icon class="button" :aria-description="THIS_DEVICE_DESCRIPTION"
              >aA</CommandButton
            >
          </span>
        </div>
        <label class="row">
          <span class="device-label">This device’s name <ThisDevice /></span>
          <input
            ref="nameField"
            v-model="nameDraft.text.value"
            class="name form-control"
            aria-label="This device’s name"
            :aria-description="THIS_DEVICE_DESCRIPTION"
            spellcheck="false"
            autocomplete="off"
            @focus="nameDraft.start()"
            @blur="nameDraft.end()"
          />
        </label>
        <p v-if="deviceError" class="note error" role="alert">{{ deviceError }}</p>
        <p class="note">Shown with the changes made here, as “updated by …”.</p>
        <template v-if="macUpdates != null">
          <div class="row">
            <span class="device-label">Check for updates <ThisDevice /></span>
            <CommandSwitch
              :checked="macUpdates"
              label="Check for updates"
              :aria-description="THIS_DEVICE_DESCRIPTION"
              on="settings.macUpdatesOn"
              off="settings.macUpdatesOff"
            />
          </div>
          <p class="note">Asks the website whether a newer version is out, at launch and every 6 hours.</p>
        </template>
      </div>

      <NotificationSettings
        v-else-if="section === 'notifications'"
        :notify="notify"
        :morning-time="morningTime"
        :time-format="timeFormat"
        :background-wakes="backgroundWakes ?? false"
      />

      <ViewSettings
        v-else-if="section === 'views'"
        :views="views ?? []"
        :selected-id="selectedViewsItem ?? null"
        :group-error="groupError"
        :group-focus="groupFocus"
        @select="(id) => emit('views-select', id)"
        @rename-group="(id, name) => emit('group-rename', id, name)"
        @create-group="(name) => emit('group-create', name)"
        @group-focused="emit('group-focused')"
        @move="(dir) => emit('views-move', dir)"
      />

      <TagSettings
        v-else-if="section === 'tags'"
        :tags="tags ?? []"
        :selected="selectedTag ?? null"
        :views="tagViews ?? []"
        :error="tagError ?? null"
        @select="(t) => emit('tag-select', t)"
        @rename="(f, t, m) => emit('tag-rename', f, t, m)"
      />

      <DataSettings v-else-if="section === 'data'" :keep="keep" />

      <SyncSettings
        v-else-if="section === 'sync'"
        :relay="relay"
        :sync="sync"
        :account-id="accountId"
        :paused="paused"
        @copy-owner-id="emit('copy-owner-id')"
      />
    </div>
  </div>
</template>

<style scoped src="./settings-rows.css"></style>
<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  flex: 1;
}

.body {
  flex: 1;
  min-height: 0;
  padding-top: var(--space-4);
}

.text-size {
  color: var(--mute);
}

.name {
  width: var(--settings-name-w);
  cursor: text;
}

.body.phone {
  display: flex;
  flex-direction: column;
  padding-top: 0;
  overflow-y: auto;
}

.body.phone .panel {
  padding: 0 var(--margin-screen) var(--space-6);
}
</style>
