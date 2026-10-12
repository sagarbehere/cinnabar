# 038. Tags: typed several at once, completed from existing ones, managed in Settings

- Status: accepted (by owner, 2026-09-30); Rename amended by 077 (R10: a merge only when chosen); amended by ADR 090 (no exception for tags made before the one-word rule)
- Date: 2026-09-30

## Context

The owner asked (day 4 of daily use) how tags are entered, separated, listed, clicked and completed. What the app did:

- The tag picker (`#`) stays open after each pick, so several tags are added one at a time; a typed `#` is optional and stripped, and tags are lowercased ([DATA-08]).
- There was no separator: a tag could contain spaces and commas, so `work, home` made one tag "work, home", which the filter language can't write as `#…` (its tag syntax stops at spaces, commas, brackets, `&`, `|`, `!`, `#` and `"`).
- The picker listed matching existing tags, but put "Create #…" first, and Enter picks the first item: typing `wor` and Enter, with `work` existing, created a new tag `wor`. This is how near-duplicate tags are made.
- There was no list of tags, no rename or delete, and a tag chip couldn't be clicked.

Settled in conversation on 2026-09-30: space and comma both separate tags; clicking a tag opens All tasks filtered by it; renaming or deleting a tag leaves saved views' filters alone; the ordering fix is enough (no "similar tag" warnings).

## Decision

1. **A tag is one word.** It may not contain whitespace or any of `, ( ) & | ! # [ ] "`, so every tag can be written as `#tag` in a filter. A leading `#` is still stripped and tags are still lowercased ([DATA-08]). This applies wherever a tag is written: the picker, Settings → Tags, drop rules, commands and the agent's API (which gets an error naming the character).
2. **Several at once.** In the tag picker, space and comma separate tags: `work home` or `#work, #home`, then Enter, adds both. Each word is completed separately (3).
3. **Completion prefers existing tags.** The picker lists the existing tags that contain what's typed, the best first: an exact match, then those starting with it, then the rest, alphabetically within each. "Create #…" comes **last**, and only when no existing tag is spelt exactly so. Enter takes the highlighted item, which is the first existing match when there is one; to create a tag that is a prefix of an existing one, move down to "Create" (or type it in full: an exact match of nothing lists "Create" first). With several words typed, Enter adds each word as typed if it exists exactly, completes it to the first existing match otherwise, and creates it if nothing matches; the list shows what Enter will add ("Add #work #home").
4. **Settings → Tags**, a new section after Properties, laid out like Settings → Views ([UI-58]): a list of every tag with how many tasks have it (open and done; tasks in the Trash don't count), and a panel for the chosen one with:
   - **Rename.** Renaming into an existing tag merges them: every task gets the other tag, once. (Amended by ADR 077, R10: core merges only when the merge was chosen; the button saying "Merge into" is that choice.) A toast names it ("Renamed #wrk to #work · 7 tasks · Undo").
   - **Delete.** Removes the tag from every task, after a confirmation naming how many; the toast has Undo.
   - **Show tasks** (5).
   Saved views and drop rules that mention the old tag are **not** changed; they match nothing more until edited. The panel lists the views whose filter or drop rules mention the tag, so this is visible before renaming or deleting.
5. **Clicking a tag chip** (on a row, or in the detail pane's Tags row next to its "Add tags" button) opens All tasks with the quick filter set to `#tag` ([UI-59]), which shows done tasks too; leaving the view clears it as usual. If All tasks has been deleted (ADR 032), the current view is filtered instead. The keyboard path is a command, "Show tag…", in `⌘K`: it opens a picker of tags and then does the same. A click on a tag chip only opens the tag; clicking elsewhere on the row selects the task as before.
6. **Tags that break rule 1** (made before it) keep working and keep their names; the picker and Settings → Tags mark them ("contains a space") so they can be renamed, and filters still reach them as `tags contains "deep work"`.

## Consequences

- New spec rules: [DATA-38] (what a tag may contain), [CMD-34] (several tags at once and completion order), [CMD-35] ("Show tag…"), [UI-65] (Settings → Tags), [UI-66] (clicking a tag). [DATA-08] points at [DATA-38]; [CMD-25] is unchanged (with several tasks selected, each typed tag toggles as before).
- Multi-word tags have to be written with `-` or `_` (`deep-work`).
- A rename or delete is one undoable transaction touching one `task_tag` row per task ([DATA-24]).

## Revisit if

The owner finds the view filters left pointing at a renamed tag a trap in practice (then: offer to update them), or keeps making near-duplicates despite the ordering (then: a "similar tags" hint).
