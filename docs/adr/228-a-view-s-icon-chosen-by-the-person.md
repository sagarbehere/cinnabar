# 228. A view's icon, chosen by the person

- Status: accepted (by owner, 2026-11-23, in conversation: "I'm accepting adr 228. Let's make sure the icons have the same style as existing ones"; decision 7 records that)
- Date: 2026-11-23

## Context

The owner asked whether people could pick an icon for each of their sidebar views. Every view a person makes shows the same filter icon, so with more than a handful of views the sidebar is read word by word; an icon per view is how a list of views is found at a glance (Things and Todoist both have one).

Most of it is already built. Every view stores an icon (`view.icon`, a synced text column, [VIEW-01]); `updateView`'s patch already takes one; the app draws a stored name through `viewIcon` (`apps/app/src/view-style.ts`), which reads a name it doesn't know as the filter icon, so a device on an older build already tolerates a newer name (§4 rule 3). *Pin as view* already sets `project`. What is missing is a set of icons to choose from (today only the nine the built-in views and pinned branches use, `VIEW_ICONS`) and a way to choose one. The app's icons are Lucide's (`@lucide/vue`, mapped by name in `Icon.vue`), so a larger set is a list of names mapped, not drawings.

## Decision

1. **Icons only.** A view's icon, chosen from a fixed set; no colour (the owner). A built-in view keeps its own tone, as now.
2. **The set:** the nine there are, and about 25 more for everyday areas of life and work, all Lucide's, mapped in `Icon.vue` under names of our own (so swapping a drawing never changes a stored value): for example home, briefcase, money, cart, heart, health, book, school, plane, car, phone, mail, people, person, gift, music, camera, code, tools, garden, pet, calendar-clock, flag, bookmark, lightbulb. The list is one constant (`VIEW_ICONS`), which `viewIcon`, the picker and their tests read, so a name can't be offered without a drawing or drawn without being offered.
3. **Where it is chosen:**
   - the view editor, an *Icon* row beside the name: the icon shown, which opens the picker; saved with the view, as its other settings are;
   - *Change icon…* on a view, in its sidebar menu (right-click, a long press on a touch screen), in Settings → Views, and in the palette (for the open view): the picker, setting the icon at once, one step to undo.
   The picker is the app's one combobox ([CMD-13]): each row the icon and its name, typing narrows ("money", "home"), and it opens on the view's current icon, so Enter keeps it (B-178's rule). Keys: none of its own, as with the view's other menu commands; the palette and the menus reach it by keyboard, the long press by touch (ADR 173).
4. **Built-in views can change theirs too.** *Reset view to default* ([VIEW-01]) puts back its own icon with the rest; *Restore built-in views* brings a deleted one back with its own.
5. **What shows it:** everywhere a view's icon is drawn today, which `viewIcon` feeds: the sidebar, the view's header, quick find and the palette's views, the phone's views screen, *Move to…*. Nothing new to draw elsewhere.
6. **Stored as now:** the icon's name in `view.icon`, one scalar written whole (§4 rule 2: one value, its last writer wins). A name this build doesn't know (written by a newer build) shows the filter icon and is kept as stored; the picker then opens with no row ticked, and choosing one writes it. Export and import carry it as they already do.

7. **One style with the icons there are** (the owner, 2026-11-23): every added icon is a Lucide outline icon, drawn through `Icon.vue` as the nine are, so it takes the same stroke width (1.75), size and colour from there; no filled icon, emoji or second icon set. The picker shows each at the size the sidebar draws it, so what is chosen is what is seen. A test holds every name in `VIEW_ICONS` to a Lucide component in `Icon.vue`'s map.

## Sync impact

None new: `view.icon` is an existing synced column, written whole by the existing `updateView` (its two-replica test covers the patch). Two devices changing the same view's icon at once: the later write wins, as for its name.

## Consequences

- One unit, perhaps two: the set and its mapping, the picker's rows, the command and its menu entries, the editor's row, the reset; the spec ([VIEW-01], [VIEW-05], [UI-21], [UI-04]) and tests (the set's names all drawn and offered; the picker by keyboard end to end; reset restores the icon).
- `VIEW_ICONS` moves from the app to ui `logic/` (the picker, in ui, reads it), or to core if the agent is to set icons later (ADR 196): ui for now, the agent has no view writes yet.

## Revisit if

People ask for colour, or for an icon of their own (an emoji, a picture): either is a second value and more design work.
