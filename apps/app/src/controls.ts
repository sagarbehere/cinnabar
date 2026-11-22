// [UI-61] What a control's click runs (ADR 101): a `CommandButton` names one command, and the app runs
// that command here, on the control's row if it has one, so a tooltip's command is always the click's.
// [CMD-33] The list checkbox asks for the guard: a click at the same spot as the last one, right after
// a row left the list, is the row below sliding under a pointer that didn't move, and is ignored.
import type { ArgsThen, CommandArgs, CommandId } from '@cinnabar/core';
import type { ControlRun } from '@cinnabar/ui/logic';

export function controlRunner<T>(o: {
  /** The store's `run`: on what is selected, without a target. */
  run: <K extends CommandId>(command: K, ...rest: ArgsThen<K, T>) => Promise<void>;
  /** Whether the Trash is open: a row is then one of its rows. */
  inTrash: () => boolean;
  /** Selecting a row (queued, so before the command); the target that is these rows' tasks (a row's, or a control's `tasks`, ADR 164). */
  list: { select: (row: string) => unknown; target: (keys: readonly string[]) => T };
  /** A Trash row: selecting it, and the target that is that row. */
  trash: { select: (row: string) => unknown; target: (row: string) => T };
  /** The target that is a view, as if it were open; none when that view is gone. */
  view: (id: string) => T | undefined;
  /** [CMD-62] The target that is a sidebar group; none when it is gone. */
  group: (id: string) => T | undefined;
  /** [CMD-33] A row left the list within `CLICK_GUARD_MS`. */
  justShifted: () => boolean;
  /** `SAME_SPOT_PX`. */
  sameSpotPx: number;
}): <K extends CommandId>(command: K, how: ControlRun<K>) => Promise<void> | undefined {
  let last = { x: -100, y: -100 };
  const guarded = (at: { x: number; y: number }) => {
    const sameSpot = Math.hypot(at.x - last.x, at.y - last.y) < o.sameSpotPx;
    if (o.justShifted() && sameSpot) return true;
    last = at;
    return false;
  };
  // ADR 138: a control may leave out arguments its command needs (a prop can't be optional by command), so no type can
  // say `args` suit `command` here; `CommandButton`'s props check what it is given. The command then fails, and the
  // queue reports it like any failed command.
  const run = <K extends CommandId>(command: K, args: CommandArgs[K] | undefined, target?: T) =>
    o.run(command, ...([args, target] as unknown as ArgsThen<K, T>));
  return (command, { args, row, view, group, tasks, guardAt }) => {
    if (guardAt && guarded(guardAt)) return undefined;
    const named = view !== undefined ? o.view(view) : group !== undefined ? o.group(group) : null;
    if (named !== null) return named === undefined ? undefined : run(command, args, named); // gone: nothing runs
    if (tasks !== undefined) return run(command, args, o.list.target(tasks)); // ADR 164: those tasks, not the selection
    if (row === undefined) return run(command, args);
    if (o.inTrash()) {
      o.trash.select(row);
      return run(command, args, o.trash.target(row));
    }
    o.list.select(row);
    return run(command, args, o.list.target([row]));
  };
}
