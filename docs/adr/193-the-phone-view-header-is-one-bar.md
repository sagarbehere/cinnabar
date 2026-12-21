# 193. The phone's view header is one bar and a date line, without the filter pill

- Status: accepted (by owner, 2026-11-04, in conversation: proposal E of the rendered header proposals, "drop only on phone"); amended by ADR 237 (the bar title's size); amended by ADR 264 (every phone screen has a view's bar)
- Date: 2026-11-04
- Amends: ADR 172 (the phone's view screen: its header), ADR 030 (the filter pill, on the phone), [VIEW-04] (every view shows its filter)

## Context

On the iPhone the view's header took about a third of the screen before the first task (242px of the app's 852 at an iPhone 15 Pro's size): the phone drew the desktop's header ([UI-04]) under its bar ("‹ Views", the sync status, "⋯"), with the desktop's 44px top padding, its 48px sides, the 36px title, the date line and the filter pill each on a line of its own (the owner, 2026-11-04, a screenshot of the Inbox).

The owner asked whether the pill earns its room: a long filter is cut short anyway, the person rarely wants to read it, and *Edit view…* shows it whole. Its one job nothing else on the phone's screen does: a view that needs repair (ADR 098) shows an empty list, and the pill says why ("Needs repair: Unknown field "energy".").

Seven layouts were rendered on the real app (WebKit, 393 × 852): A–D with the pill, E–G without it. The owner chose E, with the pill dropped on the phone only: on the desktop it sits beside the title and costs no height.

## Decision

1. **On the phone a view's header is its bar and one line under it.** The bar: "‹" alone at the top left (back to the views screen; a screen reader hears its command, *Show views*), then the view's icon and its name in the display serif at 21px (24px at the default text size, scaled by it, [UI-94]), cut short with an ellipsis when long; then the sync status and "⋯" (or *Done* while selecting) at the right, as before. The line: the date and the count ([UI-04]: "Sunday, 27 September · 11 tasks", "3 of 11 tasks" under a quick filter), starting under the name. The first task starts at about 76px from the top instead of 242.
2. **No filter pill on the phone.** The view's filter is in *Edit view…* ("⋯"), where it is whole. [VIEW-04]'s "every view shows its filter" holds there on the phone.
3. **A view that needs repair says so in the date line's place,** in the warning colour: the same words the pill showed (ADR 098 decision 1).
4. **Unchanged:** the desktop's header and the desktop's arrangement on an iPad (the pill, the 38px title); the phone's other screens (Settings, Help, the Trash, a task's screen) keep their large title; "⋯"'s menu.

## Where this lives

- `packages/ui/src/components/ViewHeader.vue` draws the phone's bar with the name in it, and the date line, when `back` (the phone); the desktop's `ScreenHeader` stays as it is. The problem's words come from the app's header (`apps/app/src/state/chrome.ts`, `viewProblems` as now), as a field of its own beside the summary, so the phone doesn't parse the summary.
- `packages/ui/tokens.css`: a type step for the bar's name (21px, scaled) and its role.
- Spec: [UI-24] (the phone's view screen), [VIEW-04] (the phone's exception), [UI-04] (which parts the phone shows). Tests naming them: the phone's e2e tests that find the title or the pill on the phone (`phone*.spec.ts`), the broken view's (`broken-view.spec.ts`, desktop: unchanged), the visual snapshots of the phone's list.

## Sync impact

None: layout only.

## Consequences

- About 170px more of the list on the phone's first screen; the view's name smaller there than the other phone screens' titles.
- The filter is one step further on the phone (*Edit view…*).

## Revisit if

The owner misses seeing a view's filter on the phone, or the name in the bar reads too small next to the rows.
