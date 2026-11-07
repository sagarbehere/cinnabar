# 198. The view editor's value boxes suggest tags and options as you type

- Status: accepted (by owner, 2026-11-07, in conversation: "Let's go with your proposals as you stated them" and "Make sure that custom (new) tags can also be entered via this UI element"; decision 3's keys by owner's delegation, D104)
- Date: 2026-11-07
- Amends: [UI-20] (the Builder's value box, typed as it is); adds [UI-97]

## Context

The owner, building a view: a Builder condition on tags offered no list of matching tags while typing, though typing a task does ([CMD-43]) and so does the Tags picker ([CMD-34]). The Builder's value box ([UI-20]) and the value box of a rule under "When a task is added or dropped here" ([DROP-06]) are plain text boxes for every field: a tag or an option must be typed exactly, from memory, and a typo gives an empty view or a rule that sets a tag no task has.

## Decision

1. **Tags, and a select's or multi-select's options.** While typing in a value box for one of those fields, a list under the box offers what matches the item being typed: existing tags ranked as the tag picker ranks them (`rankTags`), or the property's options whose label holds the typed text. Other fields offer nothing.
2. **Where:** the Builder's value box, and a drop or add rule's value box. Not yet the Text tab or the quick filter, where the field being typed must be read from free filter text first (B-120).
3. **The list never stands in for what is typed** (the owner: new tags must still be enterable). Nothing in it is highlighted until ↓ or ↑ moves into it or the pointer is over it; Enter or Tab takes the highlighted item, and with none highlighted they do what they do in the box without a list (Enter keeps the text, Tab moves on). Esc closes the list. So a new tag is typed and kept as typed; the list offers only existing tags, with no "Create" item (a filter on a tag no task has yet is valid, and a rule that adds one makes it).
4. **The item at the cursor.** In a box that holds a list ("is one of" and its kin), the item being typed is the one between the last comma before the cursor and the cursor, the cursor at its end; a taken item replaces it, written as [UI-20] says a list's item is written (quoted only when it must be), and items already in the box aren't offered again. In a box that holds one value, the whole text is the item. An item that starts with a quote offers nothing. A rule's box reads an option by its label alone ([PROP-20]), so there a taken option is written as its label, and an option whose label an earlier one has is not offered (a rule can't name it).
5. **One owner each.** Core decides what is offered and what replaces the item (`valueBoxCompletion`, beside `completionItems` in `completion.ts`, with the tag and option matching they share); the filter package writes the item (`formatConditionValue`). The UI draws the list with the one completion list (`CompletionList.vue`, its markup moved out of `EntryField`, which keeps its own placement and keys). Amended 2026-11-07 (R-368): the list's behaviour has one owner too, `useCompletionList` in `packages/ui/src/logic/completion-list.ts` (the highlight and its reveal, the placement and its following of what is shown, a take); each box keeps only its anchor, where the highlight starts, and its keys.

## Consequences

- A value box for tags or options gains a list, its keys (`VALUE_BOX_KEYS`, no modifiers, so ⌘⏎ still saves) in the `entry-field` layer, inner to the view editor's own.
- B-120 holds the Text tab and the quick filter.
