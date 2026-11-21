// The yes/no fields a view's rules decide on a task, and how they meet the ones a move writes ([TREE-15]).
import { FLAG_FIELDS, type Change, type PropId } from '@cinnabar/filter';
import type { SettledFlags } from './move-flags';
import type { OwnValues } from './own-values';
import type { Schema } from './query';

/**
 * The yes/no fields of a drop: the ones its rules name (`decided`: their values, for the move to write), what the
 * task holds once the move has written its own (`after`), and the rules' values with every field they don't
 * name left as the move left it (`keep`): each written once, by the move or after it.
 */
export function ruledFlags(schema: Schema, changes: readonly Change[]) {
  const named = new Set(changes.map((c) => c.field));
  const builtin = FLAG_FIELDS.filter((f) => named.has(f));
  const props = schema.properties.filter((p) => p.type === 'boolean');
  const yes = (v: unknown) => (typeof v === 'boolean' ? v : null);
  return {
    decided: (own: OwnValues): SettledFlags => ({
      task: Object.fromEntries(builtin.map((f) => [f, yes(own[f])])),
      props: new Map(
        props.filter((p) => named.has(p.key)).map((p): [PropId, boolean | null] => [p.id, yes(own.props[p.key])]),
      ),
    }),
    after: (own: OwnValues, written: SettledFlags | null): OwnValues => {
      const out = { ...own, tags: [...own.tags], props: { ...own.props } } as OwnValues & Record<string, unknown>;
      for (const [f, v] of Object.entries(written?.task ?? {}))
        if (v === null || v === undefined) delete out[f];
        else out[f] = v;
      for (const p of props) {
        if (!written?.props.has(p.id)) continue;
        const v = written.props.get(p.id);
        if (v === null || v === undefined) delete out.props[p.key];
        else out.props[p.key] = v;
      }
      return out;
    },
    keep: (now: OwnValues, was: OwnValues): OwnValues => {
      const out = { ...now, tags: [...now.tags], props: { ...now.props } } as OwnValues & Record<string, unknown>;
      const w = was as OwnValues & Record<string, unknown>;
      for (const f of FLAG_FIELDS)
        if (!named.has(f)) {
          if (w[f] === undefined) delete out[f];
          else out[f] = w[f];
        }
      for (const p of props)
        if (!named.has(p.key)) {
          if (was.props[p.key] === undefined) delete out.props[p.key];
          else out.props[p.key] = was.props[p.key];
        }
      return out;
    },
  };
}
