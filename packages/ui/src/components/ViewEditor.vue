<script setup lang="ts">
// The view editor (mock: paper-view-editor): Builder and Text tabs over one filter ([UI-20], ADR 034),
// the compiled SQL on request ([UI-41]); drop/add rules with their check after the filter, Layout and Display, and a live preview
// ([UI-21], [DROP-08]). It binds to the session the store made for this opening (ADR 099), which holds the draft;
// the app computes the preview and the rule check.
import { useKeyHint } from '../logic/key-hints';
import { bindKeys, useKeymap } from '../logic/keymap';
import { discardChangesQuestion, viewCountText, VIEW_EDITOR_KEYS, type ViewCount } from '@cinnabar/core';
import { formatFilter, type CompileContext, type SchemaContext } from '@cinnabar/filter';
import { computed, nextTick, onMounted, ref } from 'vue';
import { filterSql } from '../logic/editor';
import {
  canSave as mayStore,
  previewMore,
  type PreviewRow,
  type RuleCheck,
  type ViewEditorSession,
} from '../logic/view-editor';
import ChipChooser from './ChipChooser.vue';
import ConditionRow from './ConditionRow.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import DropRulesEditor from './DropRulesEditor.vue';
import Icon from './Icon.vue';
import Switch from './Switch.vue';
import ViewIconButton from './ViewIconButton.vue';
import ViewLayout from './ViewLayout.vue';

const props = defineProps<{
  mode: 'edit' | 'new';
  session: ViewEditorSession;
  ctx: SchemaContext;
  compile: CompileContext;
  preview: { count: ViewCount; rows: readonly PreviewRow[] } | null;
  check: RuleCheck | null;
  /** [UI-97] Existing tags, which a value box for tags offers as they are typed. */
  tags: readonly string[];
  /** Properties that can be shown as row chips; `byDefault`: one of the default chips (core's `defaultChips`). */
  chipOptions: { key: string; name: string; byDefault: boolean }[];
  /** A save that was refused. */
  error?: string | null | undefined;
  /** [UI-67] A view was clicked in the sidebar while there are unsaved changes: ask (the view's name as it was). */
  leaving?: string | null | undefined;
}>();
const emit = defineEmits<{
  save: [];
  cancel: [];
  /** [UI-67] The answers to "Discard your changes?". */
  stay: [];
  discard: [];
}>();

const e = props.session;
const s = e.state;
/** [UI-41] Whether the Text tab shows the compiled SQL. */
const showSql = ref(false);

/** [UI-41] The filter as SQL, with today's values written in (read-only). */
const compiledSql = computed(() => filterSql(s.draft.filter, props.compile));
const filterText = computed(() => formatFilter(s.draft.filter, props.ctx));

const errorAt = (path: number[]) =>
  s.builderError && s.builderError.path.join('.') === path.join('.') ? s.builderError.error : null;
const selected = (ev: Event) => (ev.target as HTMLSelectElement).value;
const typed = (ev: Event) => (ev.target as HTMLInputElement | HTMLTextAreaElement).value;

/** [DROP-08] Whether Save may store the draft (the store asks it too). */
const canSave = computed(() => mayStore(e, props.check));
/** [UI-67] The question's words, and its one answer besides keeping on editing (its cancel, which has the focus). */
const discarding = computed(() => discardChangesQuestion(props.mode === 'new' ? null : (props.leaving ?? null)));

const save = () => emit('save'); // the store saves only what `canSave` allows
const root = ref<HTMLElement>();
// The editor's own keys (ADR 102): Mod+Enter saves (decision 7); Esc cancels. They work wherever the
// focus is while the editor is shown ([CMD-51]): a click on a switch or a button leaves the focus on
// the page in WebKit, the Mac app's engine. While the [UI-67] question is open, it holds every key (ADR 105).
useKeymap({
  layer: 'field',
  inFields: true,
  run: bindKeys(VIEW_EDITOR_KEYS, { save: () => save, cancel: () => () => emit('cancel') }),
});
onMounted(async () => {
  await nextTick();
  root.value?.querySelector<HTMLElement>(s.tab === 'text' ? 'textarea' : '.name')?.focus();
});
const moreCount = computed(() => (props.preview ? previewMore(props.preview) : 0));
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <div ref="root" class="editor" role="form" :aria-label="mode === 'new' ? 'New view' : 'Edit view'">
    <div class="frame">
      <div class="main">
        <header class="top">
          <ViewIconButton :icon="s.draft.icon" @pick="e.setIcon" />
          <div class="heading">
            <div class="eyebrow section-label">{{ mode === 'new' ? 'New view' : 'Edit view' }}</div>
            <input
              :value="s.draft.name"
              class="name panel-title"
              @input="e.setName(typed($event))"
              aria-label="View name"
              placeholder="View name"
            />
          </div>
          <label class="pin toggle">
            <span>Pin to sidebar</span>
            <Switch :checked="s.draft.pinned" label="Pin to sidebar" @change="e.setPinned" />
          </label>
        </header>

        <div class="tabbar">
          <div class="tabs segmented" role="tablist" aria-label="Filter editor">
            <button
              v-for="[k, label] in [
                ['builder', 'Builder'],
                ['text', 'Text'],
              ] as const"
              :key="k"
              type="button"
              role="tab"
              :class="{ on: s.tab === k }"
              :aria-selected="s.tab === k"
              @click="e.selectTab(k)"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <section class="card" aria-label="Filter">
          <div class="label section-label">Filter</div>

          <template v-if="s.tab === 'builder'">
            <div class="line wrap-row">
              Show tasks matching
              <select
                :value="s.builder.mode"
                class="form-control"
                aria-label="Match"
                @change="e.setMode(null, selected($event) as 'all' | 'any')"
              >
                <option value="all">all</option>
                <option value="any">any</option>
              </select>
              of:
            </div>
            <template v-for="(item, i) in s.builder.items" :key="i">
              <div v-if="item.kind === 'group'" class="group">
                <div class="line wrap-row">
                  <select
                    :value="item.mode"
                    class="form-control"
                    aria-label="Group match"
                    @change="e.setMode(item, selected($event) as 'all' | 'any')"
                  >
                    <option value="all">all</option>
                    <option value="any">any</option>
                  </select>
                  of:
                  <button
                    type="button"
                    class="bare-button press-box x"
                    aria-label="Remove group"
                    @click="e.removeItem(i)"
                  >
                    <Icon name="close" size="s" />
                  </button>
                </div>
                <template v-for="(c, j) in item.items" :key="j">
                  <ConditionRow
                    :item="c"
                    :ctx="ctx"
                    :tags="tags"
                    @field="e.setField"
                    @op="e.setOp"
                    @value="e.setValue"
                    @remove="e.removeItem(j, item)"
                  />
                  <div v-if="errorAt([i, j])" class="err" role="alert">{{ errorAt([i, j]) }}</div>
                </template>
                <button type="button" class="text-button add-button" @click="e.addCondition(item)">
                  + Add condition
                </button>
              </div>
              <template v-else>
                <ConditionRow
                  :item="item"
                  :ctx="ctx"
                  :tags="tags"
                  @field="e.setField"
                  @op="e.setOp"
                  @value="e.setValue"
                  @remove="e.removeItem(i)"
                />
                <div v-if="errorAt([i])" class="err" role="alert">{{ errorAt([i]) }}</div>
              </template>
            </template>
            <div class="adds">
              <button type="button" class="text-button add-button" @click="e.addCondition()">+ Add condition</button>
              <button type="button" class="text-button add-button" @click="e.addGroup()">+ Add group</button>
            </div>
          </template>

          <template v-else-if="s.tab === 'text'">
            <textarea
              :value="s.text"
              class="code"
              rows="3"
              aria-label="Filter text"
              spellcheck="false"
              @input="e.setText(typed($event))"
            />
            <div v-if="s.textError" class="err" role="alert">{{ s.textError }}</div>
            <!-- [UI-41] The compiled SQL, to read and copy from; raw SQL is written in the text as sql:"…". -->
            <button
              type="button"
              class="text-button add-button show-sql"
              :aria-expanded="showSql ? 'true' : 'false'"
              @click="showSql = !showSql"
            >
              {{ showSql ? 'Hide SQL' : 'Show SQL' }}
            </button>
            <template v-if="showSql">
              <pre class="code" aria-label="Compiled SQL">{{ compiledSql }}</pre>
              <p class="note">
                The filter as SQL over tasks_v, with dates filled in as of today and now as of this minute; both are
                worked out again each time the view is shown.
              </p>
            </template>
          </template>
        </section>

        <section v-if="s.tab === 'builder'" aria-label="As text">
          <div class="label section-label">As text</div>
          <code class="code as-text">{{ filterText || 'All tasks' }}</code>
        </section>

        <!-- [UI-21] The drop rules follow the filter they are first worked out from (ADR 188 point 4). -->
        <DropRulesEditor class="card" :session="session" :ctx="ctx" :tags="tags" :check="check" />

        <div class="columns">
          <ViewLayout :session="session" :ctx="ctx" />

          <ChipChooser :session="session" :chip-options="chipOptions" />
        </div>
      </div>

      <aside class="side">
        <section class="preview" aria-label="Live preview">
          <div class="preview-head">
            <span class="label section-label">Live preview</span
            ><span class="mute">{{ preview ? viewCountText(preview.count) : '…' }}</span>
          </div>
          <template v-if="preview">
            <template v-for="r in preview.rows" :key="r.key">
              <!-- [UI-21] ADR 212's amendment, point 8: the list's group headings, in its order -->
              <div v-if="r.kind === 'heading'" class="pheading group-heading">{{ r.title }}</div>
              <div
                v-else
                class="prow"
                :class="{ context: r.context }"
                :style="{ paddingLeft: `calc(${r.depth} * var(--indent))` }"
              >
                <span class="circle" />
                <span class="ptitle">{{ r.title }}</span>
                <span class="meta">{{ r.meta }}</span>
              </div>
            </template>
            <div v-if="moreCount" class="mute more">+ {{ moreCount }} more</div>
          </template>
        </section>

        <div v-if="error" class="err" role="alert">{{ error }}</div>
        <!-- [UI-67] A way out was asked for: ask before dropping the changes, over the editor (ADR 105). -->
        <ConfirmDialog
          v-if="leaving != null"
          :title="discarding.title"
          :message="discarding.message"
          :cancel-label="discarding.stay"
          :choices="[{ value: 'discard', label: discarding.discard, danger: true }]"
          @choose="emit('discard')"
          @cancel="emit('stay')"
        />
        <!-- Not CommandButtons: the editor's keys are a scope's (VIEW_EDITOR_KEYS), and *Save view*'s changed fields are
             worked out at the job's turn, not at the click (ADR 126), so the store runs `view.save`, not the button -->
        <div class="actions">
          <button type="button" class="button" :title="hint('Cancel', VIEW_EDITOR_KEYS.cancel)" @click="emit('cancel')">
            Cancel
          </button>
          <button
            type="button"
            class="button button-primary"
            :disabled="!canSave"
            :title="hint('Save view', VIEW_EDITOR_KEYS.save)"
            @click="save"
          >
            Save view
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.editor {
  container: editor / inline-size;
  flex: 1;
  min-height: 0;
  height: 100%;
}

.frame {
  display: flex;
  height: 100%;
}

.main {
  container: editor-main / inline-size;
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding: var(--space-10) var(--margin-screen);
}

.side {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: var(--editor-side-w);
  flex-shrink: 0;
  overflow: auto;
  padding: var(--space-10) var(--margin-pane) var(--margin-pane);
  border-left: 1px solid var(--line);
  background: var(--pane);
}

.top {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-6);
}

.heading {
  flex: 1;
  min-width: 0;
}

/* [UI-118] the label over the view's name, 8px above it */
.heading > .eyebrow {
  margin-bottom: var(--space-2);
}

.label {
  margin-bottom: var(--space-3);
}

.name {
  width: 100%;
  min-height: var(--press-min); /* [UI-32] a finger's press under one */
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  outline: none;
}

.pin {
  color: var(--mute); /* the shared .toggle's line, muted */
}

.tabbar {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-5);
}

.mute,
.note {
  font-size: var(--text-note);
  color: var(--mute);
}

.card {
  margin-bottom: var(--space-5);
  padding: var(--space-5);
  border: 1px solid var(--line);
  border-radius: var(--radius-box);
  background: var(--bg);
}

/* a `.wrap-row`: a condition too wide for the column goes on below, never under the side column */
.line,
.cond {
  align-items: center;
  margin-bottom: var(--space-3);
  font-size: var(--text-ui);
}

.group {
  margin: var(--space-1) 0 var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-row);
  background: var(--chip);
}

.x {
  margin-left: auto;
  padding: var(--space-1);
}

.adds {
  display: flex;
  gap: var(--space-6);
  margin-top: var(--space-2);
}

.err {
  margin: calc(-1 * var(--space-1)) 0 var(--space-3);
  font-size: var(--text-note);
  color: var(--red);
}

.code {
  display: block;
  box-sizing: border-box;
  width: 100%;
  margin: 0 0 var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--chip);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: var(--text-field-ui);
  white-space: pre-wrap;
  word-break: break-word;
  resize: vertical;
}

.as-text {
  margin-bottom: var(--space-6);
}

.columns {
  display: grid;
  grid-template-columns: 1fr 1fr; /* each as wide as its widest control needs (the view switch); a select never widens it (ViewLayout.vue) */
  gap: var(--space-8);
}

.preview {
  flex: 1;
}

.preview-head {
  display: flex;
  justify-content: space-between;
}

.prow {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--preview-row-min-h);
  border-bottom: 1px solid var(--line);
  font-size: var(--text-ui);
}

/* a group's heading, as the list draws one: its type and colour, at the preview's size */
.pheading {
  padding: var(--space-2) 0 var(--space-1);
  font-size: var(--text-ui);
}

.prow.context {
  color: var(--mute);
}

.circle {
  width: var(--circle);
  height: var(--circle);
  flex-shrink: 0;
  border: 1.5px solid var(--mute);
  border-radius: 50%;
}

.ptitle {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  font-size: var(--text-hint);
  color: var(--mute);
}

.more {
  margin-top: var(--space-3);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}

/* [UI-87] [UI-21] Too narrow for the filter beside the side column (the phone, an iPad upright, a narrow window): the
   side column goes below the filter and the editor scrolls as one. 1000px: a condition's three fields (about 560px) beside
   `--editor-side-w` (440px); a container query takes no variable, so change it with that token (D88). */
@container editor (width < 1000px) {
  .frame {
    flex-direction: column;
    overflow: auto;
  }

  .main,
  .side {
    flex: none;
    overflow: visible;
  }

  .side {
    width: auto;
    border-top: 1px solid var(--line);
    border-left: 0;
  }
}

@container editor (width < 600px) {
  .main,
  .side {
    padding-inline: var(--row-pad);
  }

  /* the view's name keeps the line's width (B-97: beside the switch, the phone showed "This w"); the switch goes below */
  .top {
    flex-wrap: wrap;
  }

  .pin {
    flex-basis: 100%;
  }
}

/* Layout and Show on each row one above the other; the same width as ViewLayout.vue's field wrap (D88). */
@container editor-main (width < 720px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
