// The one tag list (R-11) and Settings → Tags ([UI-65], ADR 038). The list is loaded when something
// that shows tags opens and reloaded by the refresh only while one is open (ADR 057; `tagUsage` is
// too costly for every refresh). Settings → Tags adds the selected tag, the views that mention it, and
// what its clicks and buttons run.
import { tagUsage, viewsMentioningTag, type TagUsage } from '@cinnabar/core';
import { normalizeTag } from '@cinnabar/filter';
import type { SectionDeps } from '../runner';
import type { OnRefresh } from './loading';
import { shownItemGone } from './settings-panel';
import type { SettingsPhoneScreen } from '@cinnabar/ui/logic';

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
  phone: boolean;
  settings: {
    section: string;
    selectedTag: string | null;
    tagViews: string[];
    tagError: string | null;
    phoneScreen: SettingsPhoneScreen;
  };
}

/** What the tag list reads from the store, and the entry points Settings → Tags runs through (ADR 053). */
interface TagListDeps extends SectionDeps {
  state: TagListState;
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
}

const tagsScreen = (s: TagsShownState) => s.screen === 'settings' && s.settings.section === 'tags';

/** R-11 Whether anything open shows the tag list: completion in the entry row or the row editor ([CMD-43]), the tag pickers ([CMD-34], [CMD-35]), Settings → Tags ([UI-65]). */
export const showsTags = (s: TagsShownState) =>
  s.entry !== null ||
  s.editingId !== null ||
  s.picker?.kind === 'tags' ||
  s.picker?.kind === 'show-tag' ||
  tagsScreen(s);

export function tagList(d: TagListDeps) {
  const s = d.state.settings;
  /** [UI-74] The selected tag: kept while it exists, else the one that took its place; a renamed one followed, its panel kept on the phone ([UI-87]). */
  const cursor = d.listCursor({
    items: () => d.state.tags.map((t) => t.tag),
    selected: () => s.selectedTag,
    choose: (tag, followed) => {
      Object.assign(s, { selectedTag: tag, tagError: null });
      if (!followed) shownItemGone(d.state);
    },
  });
  /** [UI-65] Settles Settings → Tags on the tag list, and loads the views that mention the selected tag. */
  async function settle() {
    await cursor.settle();
    s.tagViews = s.selectedTag ? (await viewsMentioningTag(d.core, s.selectedTag)).map((v) => v.name) : [];
  }

  /** Loads the one list (every tag some task outside the Trash has, with its counts). */
  async function load() {
    d.state.tags = await tagUsage(d.core);
    if (tagsScreen(d.state)) await settle();
  }

  /** [UI-65] [UI-74] ↑ ↓ (`selection.up`, `selection.down`). */
  async function move(delta: number) {
    if (await cursor.move(delta)) await settle();
  }

  const actions = {
    // A click: queued (ADR 055), so a pending rename's or delete's follow-up can't override it.
    select: (tag: string) =>
      d.post(async () => {
        s.selectedTag = tag;
        s.tagError = null;
        await settle();
      }, 'Select a tag'),
    rename: async (from: string, to: string, merge: boolean) => {
      const done = cursor.renaming(from, normalizeTag(to)); // R-277: the tag isn't gone, it has a new name
      await d.runThen(
        'tag.rename',
        { from, to, merge },
        {
          field: (problem) => (s.tagError = problem),
          after: () => (s.selectedTag = normalizeTag(to)),
          always: async () => {
            try {
              await settle();
            } finally {
              done();
            }
          },
        },
      );
    },
  };
  d.onRefresh('the tags', async () => {
    if (showsTags(d.state)) await load(); // R-11
  });
  return { load, move, actions };
}
