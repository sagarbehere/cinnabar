---
areas: [PROP]
phase: 3
---

# Properties

User-defined properties are stored as `property_def` rows ([data-model.md](data-model.md)). The screen is Settings → Properties (mock: `docs/design/paper-properties.png`).

## Types

`text`, `long_text`, `number`, `duration` (minutes), `date`, `boolean`, `select` (ordered options), `multi_select`, `url`.

- **[PROP-25]** A type has one name wherever it is shown, built-in fields' types and custom properties' alike: in Settings → Properties' type menu and its sentences "Text", "Long text", "Number", "Duration", "Date", "Yes / no", "Select", "Multi-select", "URL"; in the property list, completion's hints and the Builder, the same in lowercase, with Status's "open / done" (Q52). (phase 3)
- **[PROP-20]** A value of any type is read and shown the same way everywhere: in the detail and bulk panes, the property picker (`.`), quick entry, a view's add rules and converting values, through one reader and one writer in core (ADR 071, R-02). An option is found by its label, exactly or ignoring case and spacing; a number must be a number (text that isn't one never saves or clears the value; the pane keeps it and says "Not a number"). A duration is typed the same way everywhere: in the detail and bulk panes, in the property picker (`.`), in quick entry ([CMD-39]), in a view's add rules and when converting values ([PROP-15]). It is minutes or hours: `15m`, `90`, `1h`, `1h 30m`, `1h30`, "1 hour", "30 minutes", "1 hour 30 minutes"; it is stored as whole minutes and shown as `1h 30m`. Text that isn't a duration never changes or clears the value: the picker offers nothing to choose and says "Not a duration", and the panes keep the typed text and say "Not a duration: 15m, 1h 30m…" under the field. An empty field in a pane clears the value, like "Clear" in the picker. A view's add rule says why its value isn't one in the same words (Q71): "Not a number", "Not a duration: 15m, 1h 30m…", "Not yes or no" for a yes/no, an option that isn't one "“High” isn’t an option of Energy" (the property by its name), and a date or a status as core's check of a rule says it ("Do date needs a date (YYYY-MM-DD) or a relative date.", for a range too: a rule sets one date); an empty value "Enter a value." (phase 3) Filters accept the short forms only ([FILT-20]).
- **[PROP-21]** A yes/no value is shown as "yes" or "no" wherever it appears as text (the entry summary, row-editor tints, the rule editor, "convert values", filter text), and "yes", "no", "true" and "false", in any case, are accepted wherever one is typed (quick entry, the rule editor, "convert values", filters). The panes show a checkbox, ticked for yes. The property picker (`.`) offers Yes, No and Clear (ADR 071). (phase 3)
- **[PROP-01]** Select option order defines comparison: options are listed highest first, and `priority >= P2` matches P1 and P2.
- **[PROP-02]** Renaming a select option's label doesn't change any task's value, because values store option ids.

## Settings screen

- **[PROP-03]** Settings → Properties supports creating, editing and deleting user properties.
- **[PROP-04]** Built-in fields (Title, Notes, Status, Do date, Due date, Deadline, Tags, Inbox, Someday) are listed; their key, type and deletion are locked, because the app depends on them. Their "Inherited by subtasks" setting is not ([PROP-17]).

- **[PROP-19]** The list shows your properties first ("Yours", then "New property"), then the built-in fields ("Built-in"), the same order as Settings → Views ([UI-58]). One of your properties is selected (as [UI-74] says: the first when the tab opens; when the selected one goes, the next); `↑ ↓` move through them. Built-in fields aren't selectable, so `↑ ↓` skip them. (phase 3)
- **[PROP-23]** A property's panel has a "Set with P" switch. On, `P` sets that property ([CMD-07]); turning it on for another moves `P` there; off leaves `P` unbound. Never set, `P` sets the property keyed `priority`, if there is one. The choice is one synced setting naming the property by id (`p_property`, as [DATA-27]'s settings are stored; unbound is stored as an empty value), so a rename keeps it, and when the property it names is deleted `P` is unbound until the switch is turned on for another. Turning it on or off is one undo step ("Set with P: Priority", "P unbound"). (phase 3) (ADR 108)

The mock lists Status as "open / done", which matches the data model since ADR 024.

## Key rename

- **[PROP-05]** A property's key is set at creation. It can only be changed through a rename migration, or by the repair of a key two properties share ([DATA-39]).
- **[PROP-06]** The rename migration rewrites `property_def.key` and every view AST (filter, sort, group, chip_props, drop_rules) that references the old key, including every column name in a raw `sql` fragment that refers to the property: the key and its derived columns (`__own`, `__from`, `__rank`), bare or quoted, in any case, keeping the quoting and the suffix. Text in single quotes (`'…'`), function calls and names declared with `AS` are left alone (ADR 069). Stored values are untouched, because `task_prop` rows reference the property's id ([DATA-22]).
- **[PROP-07]** The rename migration is atomic: on any failure, nothing changes.
- **[PROP-24]** Renaming a property onto a key that views already use (as fields or in raw SQL), left over from a deleted property, says so before saving: "3 views use `estimate` and will start using this property: …", with "Rename anyway" and Cancel. A new property made in Settings gets a key no view uses, picked when it is made, so two made in quick succession get two keys (ADR 127). A key that arrives by sync is not announced; the views simply work or need repair (ADR 069). (phase 3)

## Type change

- **[PROP-08]** These type changes are allowed directly, without converting values: text ↔ long_text, select ↔ multi_select, number ↔ duration. Before a change that alters how values are stored (select ↔ multi_select, and every change [PROP-09] covers), the step lists the views that use the property's key in raw SQL: "These views use `priority` in raw SQL and may need checking: …". Nothing is changed in them (ADR 069). Select → multi-select moves each value into a `task_option` row; multi-select → select keeps a task's one option as its value (a task with several has its value set aside, as [PROP-09] does with values that don't convert), and deletes the rows ([DATA-40]).
- **[PROP-09]** Any other type change requires "convert values", which first previews how many values will fail to convert, and lists the views that use the key in raw SQL ([PROP-08]).
- **[PROP-15]** "Convert values" goes through each value's text form: to text, a value becomes its displayed text (option labels, `1h 30m`, `YYYY-MM-DD`, `yes`/`no`); from text, it is parsed as the target type (numbers, durations such as `1h 30m` or `90`, `YYYY-MM-DD` dates, `true`/`false`/`yes`/`no`, and option labels matched case-insensitively). Anything that doesn't parse fails.
- **[PROP-10]** A value that fails to convert is moved to its `task_prop` row's `orphaned` column (and `value` becomes null); it is never silently dropped.

## Delete

- **[PROP-11]** Before deleting, the UI shows how many tasks have a value for the property and which views reference it, including views that name it only inside a raw `sql` fragment (ADR 069). After the delete, those views need repair ([PROP-12]).
- **[PROP-16]** Deleting a property soft-deletes its definition and clears its values from every task, in one undoable step.

## Inheritance (ADR 020)

- **[PROP-17]** Any property, and the built-in fields `inbox`, `someday`, do date, due date and deadline, can be marked "Inherited by subtasks" in Settings → Properties (defaults: on for `inbox`, `someday`, due date and deadline; off otherwise; not offered for title, notes, status or tags). A subtask that doesn't set the property takes its nearest ancestor's value ([DATA-31]); setting it on the subtask overrides that, and clearing it inherits again. Turning inheritance on or off changes only effective values, never stored ones, and can be undone. (phase 3)
- **[PROP-22]** A property whose key breaks [DATA-26] anyway (made before the rule, or arriving by sync or import) is left out of `tasks_v` (its values are kept), listed in Settings → Properties with "The app now uses this key; give it a new one" beside it, and renamed with the usual rename ([PROP-05], [PROP-06]). Nothing renames it automatically (ADR 069). While its key is a built-in field's name (`title`, say), that name in a view means the built-in field: such a view needs no repair, and renaming the property rewrites no view (Q65). (phase 3)
- **[PROP-12]** Views that reference a deleted property, or a property whose key the app now reserves ([PROP-22]), or whose branch task was deleted forever ([VIEW-17]), or a stored setting this version can't read (its filter, sort, grouping, chips, drop rules or layout options isn't JSON, or isn't JSON of its form: a filter that is no filter, chips that aren't a list of keys, drop rules that aren't a list of rules, layout options that aren't a map; "Its filter isn't readable.", read as that setting's default until the view is saved, which repairs it; ADR 124), are flagged "needs repair" (red dot in the sidebar, built-in views included, its tooltip giving the view's first problem) and are not silently changed.
- **[PROP-18]** A view that needs repair never affects the rest of the app: it has no sidebar count, isn't offered as a drop target or a "Move to…" destination, and is skipped when working out where a task went ([UI-42]); the list, the other views and every command keep working. Its header's filter pill and its row in Settings → Views show its problem ("Needs repair: Unknown field "energy"."), and its header counts its empty list; the view editor opens it on the Text tab with the rule written out, a missing field's value as "?" (`open & energy = ?`), and saves only once the text reads (ADR 098). (phase 3)

## Chips

- **[PROP-13]** A property's "Show as a chip by default" (`show_as_chip`) decides whether it is one of the **default chips**: every view that uses the default chips shows it, live, so a property marked later appears there at once, and no view is written when it changes. Settings → Properties says so under the checkbox, in full sentences that name the views that choose their own chips as views (ADR 100): "Priority appears as a chip on tasks in every view that uses the default chips. The Deep work and Errands views choose their own chips, so this setting doesn't change them." (up to four views named in full; more: "The Deep work, Errands, Calls and 4 more views …"); when it is off, "Views that use the default chips don't show Priority. …"; when no view chooses its own, "Priority appears as a chip on tasks in every view. (A view can choose its own chips in its editor.)" or "No view shows Priority as a chip. (…)". (phase 3)
- **[PROP-14]** Each view either uses the default chips or has **chips chosen for this view** (`chips`: `default` or `chosen`), its own list in `chip_props` in the order its rows show them, which may be empty (no chips). A view whose `chips` is neither reads as default chips. Switching to default keeps the chosen list, so switching back brings it again; while a view uses the default chips, that kept list refers to nothing: a property deleted from it doesn't make the view need repair ([PROP-12]) and isn't a use of it; a rename still rewrites it ([PROP-06]), so switching back finds the renamed key. New views, "Pin as view", the built-in views and "Reset view to default" start on the default chips; "Save as view" from the quick filter copies the open view's choice and list (ADR 100). (phase 3)
