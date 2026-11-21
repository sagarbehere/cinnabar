import { describe, expect, it } from 'vitest';
import { asChanged, type Changed } from './changed';
import type { ArgsOf, CommandId } from './commands/args';
import type { editTaskInRow } from './operations/tasks';
import type { updateView } from './operations/views';
import type { RowEdit } from './row-edit';
import type { ViewPatch } from './views';

type ViewSave = Parameters<typeof updateView>[3];
type RowSave = Parameters<typeof editTaskInRow>[3];
const call = <K extends CommandId>(_id: K, ..._args: ArgsOf<K>) => undefined; // a command call, typed as the app's `run`

// ADR 138 decision 2, lesson 4: an editor's save takes only a patch a diff made (`changedFields`, `rowEditOf`),
// never its whole draft. Each case below is a form a draft could take on its way to a save.
describe('Changed<T>: patches only a diff makes', () => {
  it('a plain ViewPatch doesn’t compile where a view’s save takes one; a changed one does', () => {
    const patch: ViewPatch = { name: 'Focus' };
    // @ts-expect-error a literal patch
    call('view.save', { id: 'v', view: { name: 'Focus' } });
    // @ts-expect-error a patch held in a variable
    call('view.save', { id: 'v', view: patch });
    // @ts-expect-error a whole view with an id
    call('view.save', { id: 'v', view: { name: 'Focus', filter: { all: [] } } });
    const id = 'v' as string | undefined;
    // @ts-expect-error an id that may be missing doesn’t make a plain patch a new view
    call('view.save', { id, view: patch });
    // @ts-expect-error the operation, called directly
    const direct: ViewSave = { id: 'v', view: patch };
    const changed = asChanged(patch);
    // @ts-expect-error a field set on a changed patch afterwards (review F2)
    changed.filter = { all: [] };
    // @ts-expect-error a changed patch spread with more fields is a plain patch again
    call('view.save', { id: 'v', view: { ...changed, filter: { all: [] } } });
    // @ts-expect-error and a draft spread over it
    call('view.save', { id: 'v', view: { ...patch, ...changed } });
    // @ts-expect-error a Partial of one loses what made it
    call('view.save', { id: 'v', view: { ...changed } as Partial<Changed<ViewPatch>> });
    expect([
      direct,
      call('view.save', { id: 'v', view: changed }),
      call('view.save', { view: { name: 'New', filter: { all: [] } } }),
    ]).toHaveLength(3);
  });

  it('a hand-built RowEdit doesn’t compile where the row editor’s save takes one; the title alone (the detail pane) does', () => {
    const edit: RowEdit = { title: 'Plan the trip' };
    // @ts-expect-error a literal edit with fields
    call('task.rename', { title: 'Plan the trip', values: { tags: [], props: {} } });
    // @ts-expect-error fields without a title
    call('task.rename', { values: { tags: [], props: {} } });
    // @ts-expect-error a clear without a title
    call('task.rename', { clear: { tags: ['home'] } });
    // @ts-expect-error an edit held in a variable, even of the title alone (its type may hold more)
    call('task.rename', edit);
    // @ts-expect-error the operation, called directly
    const direct: RowSave = { id: 't', edit };
    const changed = asChanged(edit);
    // @ts-expect-error a changed edit spread with more fields is a plain edit again
    call('task.rename', { ...changed, values: { tags: [], props: {} } });
    const either = edit as RowEdit | Changed<RowEdit>;
    // @ts-expect-error a union with one plain edit in it
    call('task.rename', either);
    const generic = <T extends RowEdit>(t: T) => {
      // @ts-expect-error a type parameter bounded by RowEdit isn’t a changed edit
      call('task.rename', t);
      return call('task.rename', asChanged<RowEdit>(t));
    };
    const plain: RowEdit = changed; // a changed edit is still an edit, for whatever reads one
    expect([
      direct,
      plain,
      generic(edit),
      call('task.rename', changed),
      call('task.rename', { title: 'x' }),
      call('task.rename'),
    ]).toHaveLength(6);
  });

  it('asChanged changes nothing at run time', () => {
    const patch = { name: 'Focus' };
    expect(asChanged(patch)).toBe(patch);
  });
});
