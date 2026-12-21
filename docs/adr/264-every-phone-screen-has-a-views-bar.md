# 264. Every phone screen has a view's bar: "‹" beside its title

- Status: **accepted (by owner, 2026-12-21, in conversation: "Trash matches Settings and Help. I think they all should have the same look as the views")**
- Date: 2026-12-21
- Amends: ADR 193 decision 4 (the phone's other screens keep their large title)

## Context

On TestFlight build 2976 the owner found the Trash's "‹" looked unlike a view's. Every phone "‹" is one component (`BarBack.vue`: the same glyph, size and colour), but a view puts it in a bar beside its icon and name ([UI-24], ADR 193), while Settings, Help and the Trash put it alone on a line above a Large Title (`PhoneScreenTop.vue`, [UI-118], ADR 193 decision 4). Beside a 40px Large Title on its own line, the same chevron reads smaller and set apart. The Trash had first been given a view's bar and was moved to the screens' look by review, as decision 4 said (76c678a). The owner chose to change the rule rather than the Trash.

## Decision

1. **Every phone screen's top is a view's bar** ([UI-24]): "‹" at the top left, then the screen's icon and its title on the same line, at a view's title size, in place of the Large Title on a line of its own. It holds for Settings and each of its sections, Help and each of its pages, and the Trash; a task's screen has its bar already ([UI-84]).
2. **The icon is the one the sidebar shows for that screen**, as a view shows its own; a screen the sidebar shows none for (a section, a page) shows its title alone.
3. **One owner:** the shared screen top (`PhoneScreenTop.vue`) draws the bar as a view's header does (`BarBack`, the same grid), so every screen changes together; no screen draws its own.
4. **"‹" is bare on every phone screen** (the owner, 2026-12-21: "bare everywhere"): no words beside it ("‹ Settings", "‹ Help", "‹ About" go), as a view's; its accessible name is "Back". The title says where you are.
5. **A screen's line under the bar starts under its title**, as a view's date and count line does (the owner, 2026-12-21): the Trash's "2 items" moves from the screen's edge to under "Trash".
6. **Unchanged:** the desktop and the iPad's desktop arrangement; what "‹" does (Back, [UI-87]); the views screen's own top.

## Consequences

- The phone has one look for "where am I, and back": the same bar on every screen.
- No phone screen keeps the Large Title ([UI-118]: the desktop's; the views screen had none); the spec's [UI-24], [UI-63], [UI-87], [UI-117] and [UI-118] say so, and the phone's screen snapshots are recorded again.

## Revisit if

The owner wants the Large Title back on the phone's screens; then for views and screens alike.
