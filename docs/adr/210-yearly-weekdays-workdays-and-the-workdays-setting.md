# 210. A year's numbered weekday, a month's numbered workday, and the Workdays setting

- Status: **accepted (by owner, 2026-11-17, in conversation)**: gaps 2 and 3 of the comparison with Todoist's repeats, a synced Workdays setting, repeats storing their days, shown against the current Workdays, and (a) a change of Workdays leaving repeats as they are: "Agreed with everything including the recommendation. Proceed with implementation". The details the conversation left open are decided under the owner's delegation (D165–D169, `docs/reviews/2026-10-20-delegated-decisions.md`).
- Date: 2026-11-17
- Amends: ADR 200 decision 20 (the closed rule set: two forms added), decision 39 (the phrases: "weekday" reads the Workdays); [DATA-27] (a second week setting)

## Context

Comparing Cinnabar's repeats with Todoist's (2026-11-17) found four forms Cinnabar can't hold. Two are common in a personal list and fit the design as it is: a numbered weekday of a month each year ("the 4th Thu of Nov", Thanksgiving) and a numbered workday of each month ("the last workday", a pay day). The engine already finds a month's numbered weekday; both are standard RFC 5545 rules. The other two (repeats more often than daily; different times on different days) are left out: the first is a timer's job, the second would make a rule decide times, which [DATA-17] and the sync rules keep with the date group.

"Every weekday" was hard-coded as Monday to Friday ([CMD-59]), while the week's start is a setting ([DATA-27]). In Israel, among others, Sunday is a workday; the owner pointed this out. A numbered workday built on the same constant would carry the mistake further.

## Decision

1. **A yearly rule may fall on a numbered weekday of its month**: `every year on the 4th Thu of Nov`, `every year on the last Mon of May`, `every 2 years on …`; the 1st to the 5th or the last, as a monthly rule's weekday. Stored `FREQ=YEARLY;BYMONTH=11;BYDAY=4TH`. A year whose month has no 5th such weekday has no occurrence, as a month without one has none today.
2. **A monthly rule may fall on a numbered workday**: `every month on the 1st workday`, `every month on the last workday`, `every N months on …`; the 1st to the 5th or the last (D166). Stored with the days it counts, explicitly: `FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1`.
3. **Workdays is a synced setting**, in Settings → General beside *Week starts on*: the days of the week that are workdays, default Monday to Friday. One yes/no row per weekday (`workday:MO` … `workday:SU`), as each built-in field's chip row is, so two devices changing different days both keep their change (§4 rule 2; D167). It is not guessed from the device's region: two devices could guess differently, and a default written at start-up would break §4 rule 4. At least one day stays a workday: turning off the last is refused; a reader that finds none (two devices each turning off a different last one) reads the default.
4. **A repeat stores the days it means.** "Weekday" and "workday" in a phrase are read as the Workdays when it is typed, and the rule written names those days. The stored rule never depends on the setting, so it means the same on every device.
5. **Shown against the current Workdays**: a weekly rule of every week on exactly the Workdays reads `every workday`; a numbered-workday rule on exactly the Workdays reads `every month on the last workday`; otherwise the days are named: `every Mon, Tue, Wed, Thu and Fri`, `every month on the last of Mon, Tue, Wed, Thu and Sun` (D168), each of which reads back as the same rule.
6. **Changing Workdays leaves every repeat as it is** (the owner's (a)): no task is rewritten; one that should follow the new days is set again.
7. **Where they are offered**: the repeat picker's suggestions and the builder's controls (D169); quick entry reads both forms like any repeat ([CMD-60]).

## Consequences

- An older build reads the two new forms as a repeat that can't be read ([DATA-51]): on such a device the task completes as a plain one until that device is updated. Nothing is lost; the rule stays as stored.
- "Every weekday" is now shown as `every workday` (D165), and still read as typed.
- Holidays are not workdays' business: a numbered workday counts the Workdays' weekdays only.

## Where this lives

The rule's type, reader and writer (`packages/core/src/repeat-rule.ts`); the engine (`repeat-engine.ts`); the phrases (`repeat-phrase.ts`), given the Workdays wherever they are read or shown; the setting's rows, reader and operation (`settings.ts`, `operations/settings.ts`), its command (`commands/settings.ts`); the builder (`repeat-builder.ts`, `RepeatBuilder.vue`) and the suggestions (`repeat-choices.ts`); Settings → General (`SettingsScreen.vue`). Spec: [DATA-52], [CMD-59], [DATA-27], [DATA-62], [UI-22], [UI-102].

## Sync impact

The setting is one row per weekday, each a scalar written whole by its own operation (§4 rules 1 and 2); its reader tolerates any stored value and no day on (§4 rule 3). A stored rule names its days, so two devices with different Workdays (one not yet synced) still read every rule alike. Setting a repeat writes as before ([DATA-59]).

## Revisit if

A holiday calendar is wanted, or a workday's ordinal beyond the 5th (a month has at least 20 workdays by default; "the 10th workday" is a payroll's).
