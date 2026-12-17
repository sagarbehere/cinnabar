# 255. A device-only setting says so in its label: a "This device" pill, and one sentence for the rest

- Status: **accepted (by owner, 2026-12-17, in conversation: "Yes, I accept ADR 255 as described")**: the owner chose the pill with the top sentence from rendered options (the real Settings components, General and Notifications, Mac and iPhone widths, light and dark), the label *Show notifications*, Settings → Sync brought in line, and the guard over the catalogue of device-kept values.
- Date: 2026-12-17
- Amends: [UI-77] and [UI-78] (Sync's switch and note), [UI-106] (the switch's label; the note under the morning summary's time, added 2026-12-16 and replaced here); the scope words of Settings → General's notes ([UI-22], [UI-94]).

## Context

Settings mixes synced settings (one value for the account, [DATA-27]) with each device's own ([DATA-13]). Which is which was said in a note under each row: "Only on this device.", "…on every device." The owner, reading Settings → Notifications, couldn't tell whether turning the morning summary off on one device turned it off on all, because "On every device." under the section read as covering the switches too (it meant the time). A first fix, a note naming "the two switches above", was rejected by the owner: it describes other controls, so it breaks when they change; and notes under every row are noise.

Most settings are synced. The device-only ones are few: this device's theme, text size and name, the Mac's *Check for updates*, in Notifications the two switches, and in Sync the switch and the relay. Help → Diagnostics' *Detailed timing* is device-only too, but it isn't in Settings.

## Decision

1. **A device-only setting carries a pill, "This device", after its label**, drawn by one component (`ThisDevice.vue`) from the tokens a chip uses, so its words and look are written once. Every device-only setting in Settings has it; a synced one has none.
2. **One sentence at the top of each Settings section that has a device-only setting** (General, Notifications, Sync while this device syncs): "Settings apply to all your devices, except those marked *This device*." The rest go unmarked: synced is the default, stated once.
3. **The notes lose their scope words** ("Only on this device.", "on every device"); a note that explains something else stays. The note under the morning summary's time goes.
4. ***Notify on this device* becomes *Show notifications***, and *Sync on this device* becomes *Sync*, the pill saying the rest; Sync's note loses "Each device keeps its own relay."
5. **The pill follows its label's words; the control keeps its size.** When the line is too short (the phone, a large text size), the pill moves under the label with them; a switch stays beside them at its full size, and a menu, a field or a value goes under the label, as Workdays' toggles do on the phone ([UI-118]). *Amended (by owner, 2026-12-17, in conversation: "Yes to (A)"): first "the pill stays on its label's line", which could hold only by squashing the switch beside it (review F1 of 7e5b3b9).*
6. **A guard:** core says which device-kept values ([DATA-13]'s catalogue, `LOCAL_STATE`) are settings a person sets in Settings, and a test fails on a device-kept value that is neither one of them nor named as something else with its reason, so a new device-only setting can't be added without deciding its pill.

## Consequences

- Scope is said where the setting is and in the same way everywhere; a setting added later says its scope by having the pill or not, and no note elsewhere needs rewording.
- A screen reader reading the row reads the pill; one tabbing to the control hears its name, which doesn't include the pill, so each marked control carries the description "Applies to this device only." (review F5 of 7e5b3b9).
- *Home time zone*'s note said "each device keeps its own" (meaning each device's own Today), which under the sentence read as the setting's scope; it now says "The zone an AI agent uses for “today”. Each device’s own Today follows its own clock." (the agent's words, review F3 of 7e5b3b9; the owner may change them).

## Where this lives

`packages/ui/src/components/ThisDevice.vue`; `SettingsScreen.vue` (General, and the sentence); `NotificationSettings.vue`; `settings-rows.css`. `SyncSettings.vue`; the guard beside `LOCAL_STATE` (`packages/core/src/local-state.ts`). The spec: [UI-120], [UI-106], [UI-77], [UI-78].

## Sync impact

None: words and looks only.
