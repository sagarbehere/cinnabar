import { asPropKey } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { chipChoices, chipDefaultNote, chipsModeOf, viewChips } from './view-chips';

const props = [
  { key: asPropKey('priority'), show_as_chip: true },
  { key: asPropKey('estimate'), show_as_chip: false },
  { key: asPropKey('energy'), show_as_chip: true },
];
const notes = [{ key: 'notes' as const, show_as_chip: true }];
const keys = (ps: readonly { key: string }[]) => ps.map((p) => p.key);

describe('which chips a view shows (ADR 100)', () => {
  it('[PROP-13] the default chips are the marked built-ins (ADR 190), then the marked properties, in Settings order', () => {
    expect(keys(viewChips({ chips: 'default', chip_props: ['estimate'] }, props, []))).toEqual(['priority', 'energy']);
    expect(keys(viewChips({ chips: 'default', chip_props: [] }, props, notes))).toEqual([
      'notes',
      'priority',
      'energy',
    ]);
    expect(
      keys(viewChips({ chips: 'default', chip_props: [] }, props, [{ key: 'notes', show_as_chip: false }])),
    ).toEqual(['priority', 'energy']);
  });

  it('[PROP-13] ADR 201: the dates marked come last among the default chips, Do, Due, Deadline; chosen, where the list puts them', () => {
    const builtins = [
      { key: 'notes' as const, show_as_chip: true, builtin: 'icon' as const },
      { key: 'do_date' as const, show_as_chip: true, builtin: 'date' as const },
      { key: 'due_date' as const, show_as_chip: true, builtin: 'date' as const },
      { key: 'deadline' as const, show_as_chip: false, builtin: 'date' as const },
    ];
    expect(keys(viewChips({ chips: 'default', chip_props: [] }, props, builtins))).toEqual([
      'notes',
      'priority',
      'energy',
      'do_date',
      'due_date',
    ]);
    expect(
      keys(viewChips({ chips: 'chosen', chip_props: ['deadline', 'priority', 'do_date'] }, props, builtins)),
    ).toEqual(['deadline', 'priority', 'do_date']);
  });

  it('[PROP-14] chosen chips are the view’s list, in its order; a key the schema no longer has is left out', () => {
    expect(keys(viewChips({ chips: 'chosen', chip_props: ['energy', 'gone', 'estimate'] }, props, notes))).toEqual([
      'energy',
      'estimate',
    ]);
    expect(viewChips({ chips: 'chosen', chip_props: [] }, props, notes)).toEqual([]);
    expect(
      keys(
        viewChips({ chips: 'chosen', chip_props: ['estimate', 'notes'] }, props, [
          { key: 'notes', show_as_chip: false },
        ]),
      ),
    ).toEqual(['estimate', 'notes']); // ADR 190: chosen whatever its default
  });

  it('[UI-21] the editor’s choices say which are default chips: the built-ins (ADR 190), then the properties in Settings order', () => {
    const builtins = [
      { key: 'notes' as const, name: 'Notes', show_as_chip: true, builtin: 'icon' as const },
      { key: 'due_date' as const, name: 'Due date', show_as_chip: true, builtin: 'date' as const },
    ];
    expect(
      chipChoices(
        props.map((p) => ({ ...p, name: p.key.toUpperCase() })),
        builtins,
      ),
    ).toEqual([
      { key: 'notes', name: 'Notes', byDefault: true },
      { key: 'priority', name: 'PRIORITY', byDefault: true },
      { key: 'estimate', name: 'ESTIMATE', byDefault: false },
      { key: 'energy', name: 'ENERGY', byDefault: true },
      { key: 'due_date', name: 'Due date', byDefault: true }, // ADR 201: the dates last, as among the default chips
    ]);
  });

  it('[PROP-14] a stored value other than “chosen” reads as the default chips', () => {
    expect([chipsModeOf('chosen'), chipsModeOf('default'), chipsModeOf(null), chipsModeOf('board')]).toEqual([
      'chosen',
      'default',
      'default',
      'default',
    ]);
  });
});

describe('Settings’ note under “Show as a chip by default” (ADR 100)', () => {
  const on = { name: 'Priority', show_as_chip: true };
  const off = { name: 'Priority', show_as_chip: false };

  it('[PROP-13] names the views that choose their own chips, as views', () => {
    expect(chipDefaultNote(on, ['Deep work', 'Errands'])).toBe(
      'Priority appears as a chip on tasks in every view that uses the default chips. The Deep work and Errands views choose their own chips, so this setting doesn’t change them.',
    );
    expect(chipDefaultNote(off, ['Deep work'])).toBe(
      'Views that use the default chips don’t show Priority. The Deep work view chooses its own chips, so this setting doesn’t change it.',
    );
  });

  it('[PROP-13] names up to four views, then “and N more”', () => {
    expect(chipDefaultNote(on, ['A', 'B', 'C', 'D'])).toContain('The A, B, C and D views choose');
    expect(chipDefaultNote(on, ['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toContain('The A, B, C and 4 more views choose');
  });

  it('[PROP-13] with no view choosing its own, says what every view shows', () => {
    expect(chipDefaultNote(on, [])).toBe(
      'Priority appears as a chip on tasks in every view. (A view can choose its own chips in its editor.)',
    );
    expect(chipDefaultNote(off, [])).toBe(
      'No view shows Priority as a chip. (A view can choose its own chips in its editor.)',
    );
  });
});
