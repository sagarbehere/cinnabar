// The one tag list (R-11) and Settings → Tags ([UI-65], ADR 038). The list is loaded when something
// that shows tags opens and reloaded by the refresh only while one is open (ADR 057; `tagUsage` is
// too costly for every refresh). Settings → Tags adds the selected tag, the views that mention it, and
// what its clicks and buttons run.
import { tagUsage, viewsMentioningTag, type CoreContext, type TagUsage } from '@cinnabar/core';
import { normalizeTag } from '@cinnabar/filter';
import type { CommandJob } from './runner';

/** What tells whether tags are shown: the entry row, the row editor, a picker, the open screen. */
export interface TagsShownState {
  entry: unknown;
  editingId: string | null;
  picker: { kind: string } | null;
  screen: string;
  settings: { section: string };
}

interface TagListState extends TagsShownState {
  tags: TagUsage[];
  settings: { section: string; selectedTag: string | null; tagViews: string[]; tagError: string | null };
}

/** What the tag list reads from the store, and the entry points Settings → Tags runs through (ADR 053). */
interface TagListDeps {
  core: CoreContext;
  state: TagListState;
  post: (job: () => unknown, name?: string) => void;
  run: (id: string, args?: unknown) => Promise<void>;
  runThen: (id: string, args: unknown, o: Omit<CommandJob, 'run' | 'problem'>) => Promise<void>;
}

const tagsScreen = (s: TagsShownState) => s.screen === 'settings' && s.settings.section === 'tags';

/** R-11 Whether anything open shows the tag list: completion in the entry row or the row editor ([CMD-43]), the tag pickers ([CMD-34], [CMD-35]), Settings → Tags ([UI-65]). */
export const showsTags = (s: TagsShownState) =>
  s.entry !== null || s.editingId !== null || s.picker?.kind === 'tags' || s.picker?.kind === 'show-tag' || tagsScreen(s);

export function tagList(d: TagListDeps) {
  const s = d.state.settings;
  /** [UI-65] Settles Settings → Tags on the tag list: the selected tag stays selected while it exists, else the first. */
  async function settle() {
    const tags = d.state.tags;
    const selected = tags.find((t) => t.tag === s.selectedTag)?.tag ?? tags[0]?.tag ?? null;
    const views = selected ? (await viewsMentioningTag(d.core, selected)).map((v) => v.name) : [];
    if (selected !== s.selectedTag) s.tagError = null;
    Object.assign(s, { selectedTag: selected, tagViews: views });
  }

  /** Loads the one list (every tag some task outside the Trash has, with its counts). */
  async function load() {
    d.state.tags = await tagUsage(d.core);
    if (tagsScreen(d.state)) await settle();
  }

  const actions = {
    // A click: queued (ADR 055), so a pending rename's or delete's follow-up can't override it.
    select: (tag: string) => d.post(async () => {
      s.selectedTag = tag;
      s.tagError = null;
      await settle();
    }, 'Select a tag'),
    rename: async (from: string, to: string, merge: boolean) => {
      await d.runThen('tag.rename', { from, to, merge }, {
        field: (problem) => (s.tagError = problem), after: () => (s.selectedTag = normalizeTag(to)), always: () => settle(),
      });
    },
    remove: (tag: string) => d.runThen('tag.delete', { tag }, {}),
    show: (tag: string) => d.run('tag.show', { tag }),
  };
  return { load, actions };
}
