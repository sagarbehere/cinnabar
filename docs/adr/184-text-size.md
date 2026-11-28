# 184. Text size: a setting per device, and larger text by default

- Status: accepted (by owner, 2026-10-23, in conversation: a text-size setting per device, "aA" in Settings only, a number stored and set with a slider, titles from 13 to 24px, 17px by default on every device, the iPhone's own text size not followed); the details below the choice (the tokens it scales, the commands, no keys of their own) accepted (by owner's delegation, 2026-10-20); amended by ADR 237 if the owner accepts it (proposed, 2026-11-28: the scale, point for point)
- Date: 2026-10-23

## Context

The type scale is fixed (`--type-1`…`--type-11` in `packages/ui/tokens.css`, 10–38px; a task's title 15px, a row 38px tall). On the owner's iPhone the titles read small, and some people want larger text on the desktop too. The owner asked for a text-size setting, kept per device (first as four steps, then as a number set with a slider), and for larger text by default on every device, the phone's task titles about 17px (2026-10-23). iOS has its own text size (Dynamic Type), which a web page can read only in Apple's webviews, through `font: -apple-system-body`.

## Decision

1. **What is stored: one number, a task title's size in whole pixels**, from 13 to 24 (the owner, 2026-10-23: a number internally, not named steps). The scale is that size ÷ 15, today's title. A stored value outside the range reads as the nearest end, and one that isn't a number as unset, so a later change of range can't break a device ([DATA-13]'s tolerant readers).
2. **Where and how it is set:** Settings → General has *Text size* with the size shown ("17 px") and an *aA* button, which opens a small panel (a sheet on the phone): a slider between a small and a large "A", snapping to each pixel, the text resizing as it moves, a sample line, and *Default*. The slider takes ← → (and ↑ ↓, Home, End) as a slider does. *Larger text* and *Smaller text* move one pixel, and *Text size…* opens the panel, all three in the palette, with no key of their own: ⌘+ and ⌘− stay the browser's zoom.
3. **What it scales:** one factor, `--title-scale` on the root, multiplies every `--type-*` step and the lengths that hold text: a row's height (`--row-h`, `--row-h-phone`), the indent (`--indent`, `--indent-phone`), lengths rounded to whole pixels (amended 2026-10-24, D69: the factor named `--title-scale`, once `--text-scale`; the checkbox column, `--row-check`, no longer listed). The icons scale too (amended by owner, 2026-10-31, in conversation: "the icons should scale too, together with the text size"): by `--icon-scale`, the size ÷ 17, since they were drawn at the default title, so they look as drawn at 17px; the linger ring by `--linger-ring`. Gaps, radii, the sidebar's and the panes' widths and `--hit-min` stay as they are; a control's press area is never smaller than 44px on the phone, at any size.
4. **The default is larger:** with nothing chosen, titles are 17px on every device, the desktop's included (the owner, 2026-10-23: "I like 17px as the desktop default"; the phone's was 17 already). *Default* forgets the choice, so the device shows 17px again.
5. **Per device, never synced:** the choice is a local value of this device (`TEXT_SIZE`, scope `device`, [DATA-13]), like the theme: a join or an erase carries it ([UI-23], [CMD-53]); other windows of the app follow it (ADR 167).
6. **The iPhone's own text size is not followed** (below): the slider is the one control.
7. **Layout holds at every size:** the screens are checked at 390px wide at 24px ([UI-32]); a row's title wraps or truncates as it does today ([UI-56]); no fixed height cuts text.

## Where this lives

- `packages/ui/tokens.css`: `--title-size`, `--title-scale` and the scaled tokens; `packages/core/src/commands/text-size.ts`: the setting's value, its range and one default, and the commands beside Settings'; `packages/ui/src/logic/text-size.ts`: applying it on the root and following other windows (a device value, `startDeviceValue`, as the theme is).
- `packages/ui/src/components/SettingsScreen.vue`: the row; a new `TextSizePanel` (the slider; a dialog on the desktop, a sheet on the phone, ADR 172 decision 5).
- Spec: [UI-94] (the setting and its defaults), [CMD-54] (the commands).
- Visual snapshots: the stories render at the default, 17px; each changes once when this lands, with stories of the panel and of a list at 24px at 390px.

## Sync impact

None: a local value of this device.

## Consequences

- Text is larger by default everywhere: every visual snapshot changes once, and lines and rows a little taller (a 38px row becomes 43px at 17px).
- Sizes keep coming from tokens only; a component that sized itself in px around text would not scale (the stylelint rule of ADR 172 decision 4 already sends sizes to tokens).

## Not followed: the iPhone's own text size

**The iPhone's own text size** (Dynamic Type, iOS Settings → Display & Brightness → Text Size; body text 17px at its normal setting, about 14–23px, and up to about 53 with Accessibility's larger sizes). A page can read it only in Apple's webviews, through `font: -apple-system-body`, taking its size and keeping the app's font. Not followed (the owner agreed, 2026-10-23): two controls for one size, with no clear winner; its accessibility sizes are larger than the layout holds, so it would be capped anyway; it exists only in Safari, the Home Screen app and the Mac app's webview; and its normal setting is the app's default already. Starting from the system's size on the iPhone while nothing was chosen in the app can be added later without changing what is stored.

## Revisit if

The owner wants it synced across devices, or a step proves too small or too large on a device.

## As built

D69: the factor is `--title-scale`, from `--title-size` (`--text-` names the font roles); `--row-check` doesn't scale (it is the padding, the chevron's gutter and the gap, none of which scale); the type steps round to whole pixels like the lengths; `tokens.css` holds the default as `--title-size: 17`, held equal to core's `TEXT_SIZES.default` by `design.test.ts`, and the app sets `--title-size` on the root to the kept size or the default (`startTextSize`, `packages/ui/src/logic/text-size.ts`).
