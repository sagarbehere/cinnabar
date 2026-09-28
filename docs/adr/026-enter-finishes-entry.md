# 026. In the entry row, Enter finishes and ⇧Enter adds another

- Status: accepted (by owner, 2026-09-28)
- Date: 2026-09-28

## Context

Creating tasks happens in an entry row in the list ([CMD-27], [UI-52]). Until now, Enter created the task and always opened another empty entry row below it, so every entry ended with an extra key: `Esc`, or Enter on the empty row. In daily use the owner found this bad: the most common case, adding one task, paid for the less common one, adding several, and there was always an empty row left to dismiss.

Options considered (shown to the owner as keystroke flows):

1. Enter finishes; ⇧Enter creates the task and opens the next row.
2. Keep Enter continuing, but let the empty trailing row end itself on any other action.
3. Enter finishes and the new task becomes the cursor, so `N` again adds the next one below it (changes the rule that entry never moves the selection).
4. Keep it as it is.

## Decision

Option 1, chosen by the owner:

- **Enter** creates the task and ends the entry. Nothing is left to dismiss.
- **⇧Enter** creates the task and opens the next entry row right below it, at the same level (as Enter did before). `Tab` / `⇧Tab` still nest the row being typed, and [CMD-29] placement is unchanged.
- Enter or ⇧Enter on an empty row, `Esc`, and a click elsewhere end the entry, as before.

## Consequences

- One task: `N`, title, `⏎`, one key fewer than before. Several: `⇧⏎` after each but the last, then `⏎`, with no extra key at the end.
- Adding several tasks now needs a modifier on all but the last; forgetting it ends the entry after the first (`N` or `⌘N` starts it again).
- ⇧Enter has to be discoverable. It's in the spec's shortcut table; the in-app shortcut sheet lists only commands, and the entry row's own keys (Tab, ⇧Tab, Esc, now ⇧Enter) have never been in it.

## Revisit if

Bulk entry turns out to be common enough that holding Shift gets in the way, or the owner keeps ending entries by accident.
