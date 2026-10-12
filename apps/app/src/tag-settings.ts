// Settings → Tags ([UI-65], ADR 038): its list, the selected tag and the views that mention it, and
// what its clicks and buttons run. Moved out of the store unchanged.
import { tagUsage, viewsMentioningTag, type CoreContext, type TagUsage } from '@cinnabar/core';
import { normalizeTag } from '@cinnabar/filter';
import type { CommandJob } from './runner';

interface TagSettingsState {
  tags: TagUsage[];
  selectedTag: string | null;
  tagViews: string[];
  tagError: string | null;
}

/** What Settings → Tags reads from the store, and the entry points it runs through (ADR 053). */
interface TagSettingsDeps {
  core: CoreContext;
  settings: TagSettingsState;
  post: (job: () => unknown, name?: string) => void;
  run: (id: string, args?: unknown) => Promise<void>;
  runThen: (id: string, args: unknown, o: Omit<CommandJob, 'run' | 'problem'>) => Promise<void>;
}

export function tagSettings(d: TagSettingsDeps) {
  const s = d.settings;
  /** [UI-65] Reloads Settings → Tags; the selected tag stays selected while it exists, else the first. */
  async function load() {
    const tags = await tagUsage(d.core);
    const selected = tags.find((t) => t.tag === s.selectedTag)?.tag ?? tags[0]?.tag ?? null;
    const views = selected ? (await viewsMentioningTag(d.core, selected)).map((v) => v.name) : [];
    if (selected !== s.selectedTag) s.tagError = null;
    Object.assign(s, { tags, selectedTag: selected, tagViews: views });
  }

  const actions = {
    // A click: queued (ADR 055), so a pending rename's or delete's follow-up can't override it.
    select: (tag: string) => d.post(async () => {
      s.selectedTag = tag;
      s.tagError = null;
      await load();
    }, 'Select a tag'),
    rename: async (from: string, to: string, merge: boolean) => {
      await d.runThen('tag.rename', { from, to, merge }, {
        field: (problem) => (s.tagError = problem), after: () => (s.selectedTag = normalizeTag(to)), always: () => load(),
      });
    },
    remove: (tag: string) => d.runThen('tag.delete', { tag }, {}),
    show: (tag: string) => d.run('tag.show', { tag }),
  };
  return { load, actions };
}
