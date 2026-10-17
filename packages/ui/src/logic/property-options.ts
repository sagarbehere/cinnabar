// Settings → Properties: editing a select's options as a list ([PROP-02]). Each function returns the
// new list, or null when nothing changes; the pane sends it as the property's options.

export interface OptionDraft {
  id?: string;
  label: string;
  color?: string;
}

/** The colours an option cycles through, in order. */
const COLORS = ['red', 'star', 'acc', 'ok', 'mute'];

/** The option at `i` moved by `delta` places, or null at either end. */
export function movedOption(opts: readonly OptionDraft[], i: number, delta: number): OptionDraft[] | null {
  const j = i + delta;
  if (j < 0 || j >= opts.length) return null;
  const next = [...opts];
  [next[i], next[j]] = [next[j] as OptionDraft, next[i] as OptionDraft];
  return next;
}

/** The option with this id relabelled (a label is typed for an option, by id: R-79), or null for a blank label or an option gone. */
export const relabelledOption = (opts: readonly OptionDraft[], id: string, label: string): OptionDraft[] | null =>
  label.trim() && opts.some((o) => o.id === id) ? opts.map((o) => (o.id === id ? { ...o, label } : o)) : null;

/** The option at `i` with the next colour. */
export const recoloredOption = (opts: readonly OptionDraft[], i: number): OptionDraft[] =>
  opts.map((o, k) => (k === i ? { ...o, color: COLORS[(COLORS.indexOf(o.color ?? 'mute') + 1) % COLORS.length] as string } : o));

/** A new option at the end, "Option N". */
export const withNewOption = (opts: readonly OptionDraft[]): OptionDraft[] => [...opts, { label: `Option ${opts.length + 1}` }];

/** The option at `i` removed. */
export const withoutOption = (opts: readonly OptionDraft[], i: number): OptionDraft[] => opts.filter((_, k) => k !== i);
