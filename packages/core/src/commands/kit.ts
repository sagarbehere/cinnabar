// What every command definition uses (ADR 064): the conditions, the label wording, the UI it calls,
// and where it acts.
import { CoreError } from '../context';
import type { BareCommandId, CommandArgs, CommandId } from './args';
import type { View } from '../views';
import type { Command, CommandContext, RunContext } from './registry';
import { quotedTitle } from '../title-text';

/**
 * Registers a command, its arguments those `CommandArgs` names for its id (ADR 138); [CMD-31] one that can't run
 * without arguments must stay out of the palette, and has no key (a key passes none).
 */
export type Add = <K extends CommandId>(
  c: Command<CommandArgs[K]> & { id: K } & ([K] extends [BareCommandId] ? unknown : { palette: false; keys?: never }),
) => void;

export const notEditing = (ctx: CommandContext) => !ctx.editing;
export const hasSelection = (ctx: CommandContext) => ctx.selection.length > 0;
/** [UI-74] [CMD-51] The screen shows a list for ↑ ↓ to move in. */
export const hasList = (ctx: CommandContext) => ctx.list !== false;

/** [CMD-30] An undo label (and so its toast) that names the task: New task “Buy milk”, its title as text names it (B-109). */
export const named = (what: string, title: string) => `${what} ${quotedTitle(title)}`;

export const ui = (ctx: CommandContext) => {
  if (!ctx.ui) throw new CoreError('This command needs the app’s user interface.');
  return ctx.ui;
};

/** R-143: the device's own effects (sync, keeping, updates, theme, label), which only an app on a device has. */
export const device = (ctx: CommandContext) => {
  if (!ctx.device) throw new CoreError('This command needs the app on a device.');
  return ctx.device;
};

/** ADR 064: acts on the screen it is run from (the Trash, Help), not the list behind it. */
export const stays = <C extends Command<never>>(c: C): C => ({ ...c, screen: 'stays' });
/** ADR 064: goes somewhere else; its key works on every screen ([CMD-32]). */
export const goes = <C extends Command<never>>(c: C): C => ({ ...c, screen: 'goes' });

/** [CMD-31] Plain navigation keys stay out of the palette. */
export const keyOnly = <C extends Command<never>>(c: C): C => ({ ...c, palette: false });

/** A command that only calls the app (its UI, `ui(ctx)`, or the device's actions, `device(ctx)`). */
export function uiCommand<K extends CommandId>(
  id: K,
  title: string,
  keys: Command['keys'],
  run: (ctx: CommandContext) => void | Promise<void>,
): Command & { id: K } {
  return {
    id,
    title,
    ...(keys ? { keys } : {}),
    run: async (ctx) => {
      await run(ctx);
    },
  };
}

/** The command, offered and runnable only when `when` holds. */
export const onlyWhen = <C extends Command<never>>(when: (ctx: CommandContext) => boolean, c: C): C => ({ ...c, when });

/** A context with the view open: what `viewCommand` hands its command. */
type OnView<T extends CommandContext> = T & { view: View };
const viewOpen = <T extends CommandContext>(ctx: T): ctx is OnView<T> => ctx.view !== undefined;

/**
 * A command offered only while a view is open, whose `when` and `run` see that view as there (R-228): none reads
 * `ctx.view` unchecked. The registry runs a command only when its `when` holds, so `run` always has the view.
 */
export function viewCommand<K extends CommandId, R extends Omit<Command<CommandArgs[K]>, 'id' | 'when' | 'run'>>(
  c: R & {
    id: K;
    when?: (ctx: OnView<CommandContext>) => boolean;
    run: (ctx: OnView<RunContext>, args: CommandArgs[K]) => void | Promise<void>;
  },
): Omit<R, 'when' | 'run'> & Pick<Command<CommandArgs[K]>, 'when' | 'run'> & { id: K } {
  // its fields as given (an argument-taking command's `palette: false`, [CMD-31]), with `when` and `run` over the view
  const { when, run, ...rest } = c;
  return {
    ...rest,
    when: (ctx) => viewOpen(ctx) && (when?.(ctx) ?? true),
    run: async (ctx, args) => {
      if (!viewOpen(ctx)) throw new CoreError('Open a view first.'); // the type's narrowing: the registry never runs it so
      await run(ctx, args);
    },
  };
}
