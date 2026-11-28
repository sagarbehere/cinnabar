<script setup lang="ts">
// [UI-116] Help → Diagnostics, where the log is written (the iPhone and the iPad, ADR 232 decisions 1 and 8): the privacy
// line; *Detailed timing* and its note, set apart from the lines; the wakes' summary in a place of its own; then the
// log ([UI-113]), newest first, with *Copy*, which the parent starts at the click or its key (iOS allows the clipboard
// only while they are handled, so a key of its own, not a queued command), and *Clear*, the command
// `help.clearDiagnostics`, by its button or its key (`DIAGNOSTICS_KEYS`, held while there are lines).
import { DIAGNOSTICS_KEYS, WAKE_WORDS } from '@cinnabar/core';
import { useCommand, useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, textSelected, useKeymap } from '../logic/keymap';
import CommandButton from './CommandButton.vue';
import CommandSwitch from './CommandSwitch.vue';
import HelpPage from './HelpPage.vue';

const props = defineProps<{
  /** The wakes' summary, a line per build (ADR 232 decision 3), and the log's lines, newest first. */
  log: { summary: readonly string[]; lines: readonly string[] };
  /** This device's *Detailed timing* switch (ADR 232 decision 5). */
  detailed: boolean;
}>();
const emit = defineEmits<{ copy: [] }>();

const { run } = useCommand();
useKeymap(
  {
    layer: 'screen',
    run: bindKeys(DIAGNOSTICS_KEYS, {
      copy: () => (textSelected() ? undefined : () => emit('copy')),
      clear: () => () => run('help.clearDiagnostics', {}),
    }),
  },
  () => props.log.lines.length > 0,
);
const keyText = useKeyText();
</script>

<template>
  <HelpPage :label="WAKE_WORDS.heading">
    <p class="intro">{{ WAKE_WORDS.privacy }}</p>
    <div class="setting">
      <label class="timing-row">
        <span>{{ WAKE_WORDS.detailed }}</span>
        <CommandSwitch
          :checked="detailed"
          :label="WAKE_WORDS.detailed"
          on="settings.detailedTimingOn"
          off="settings.detailedTimingOff"
        />
      </label>
      <p class="detail-note">{{ WAKE_WORDS.detailedNote }}</p>
    </div>
    <section v-if="log.summary.length" class="summary" aria-labelledby="diagnostics-summary">
      <h3 id="diagnostics-summary" class="section-label">{{ WAKE_WORDS.summary }}</h3>
      <p v-for="(line, i) in log.summary" :key="i">{{ line }}</p>
    </section>
    <section aria-labelledby="diagnostics-log">
      <div class="log-head">
        <h3 id="diagnostics-log" class="section-label">{{ WAKE_WORDS.log }}</h3>
        <span v-if="log.lines.length" class="buttons">
          <button
            type="button"
            class="button button-small"
            :title="withKey('Copy', keyText(DIAGNOSTICS_KEYS.copy))"
            @click="emit('copy')"
          >
            Copy
          </button>
          <CommandButton
            command="help.clearDiagnostics"
            :label="withKey('Clear', keyText(DIAGNOSTICS_KEYS.clear))"
            class="button button-small"
          >
            Clear
          </CommandButton>
        </span>
      </div>
      <ol v-if="log.lines.length" class="lines">
        <li v-for="(line, i) in log.lines" :key="i">{{ line }}</li>
      </ol>
      <p v-else class="empty">{{ WAKE_WORDS.none }}</p>
    </section>
  </HelpPage>
</template>

<style scoped>
.intro,
.detail-note,
.lines,
.empty {
  color: var(--mute);
}

.setting {
  margin: var(--space-5) 0 var(--space-8);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--line);
}

.timing-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  min-height: var(--settings-row-min-h);
}

.detail-note {
  margin: 0;
  font-size: var(--text-note);
}

.summary {
  margin: 0 0 var(--space-8);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-box);
  background: var(--pane);
}

.summary h3 {
  margin: 0 0 var(--space-2);
}

.summary p {
  margin: 0;
}

.summary p + p {
  margin-top: var(--space-2);
}

.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-2);
}

.log-head h3 {
  margin: 0;
}

.buttons {
  display: flex;
  gap: var(--space-2);
}

.lines {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-note);
}

.lines li {
  margin: 0;
}

.lines li + li {
  margin-top: var(--space-2);
}

.empty {
  margin: 0;
}
</style>
