// [UI-23] [UI-113] [CMD-64] ADR 144 and its Amendment 1: copying to the clipboard at the key or click that asked for it,
// the one way: Settings → Sync's copies and the wake log's, and a command that copies (*Copy link*) from its key, its
// palette pick or its menu item.
import type { AnyCommand, BareCommandId, CommandContext, CommandId, CommandRegistry } from '@cinnabar/core';
import type { JobName, JobRun, Runner, SectionDeps } from '../runner';
import type { RunBy } from '../screen-keys';
import type { Target } from '../target';

type Copy = (text: string) => Promise<void>;

/** Starts the copy now; its outcome, never a rejection, for the job that follows to read. */
const started = (copy: Copy, text: string): Promise<{ error: unknown } | null> =>
  copy(text).then(
    () => null,
    (error: unknown) => ({ error }),
  );

/** A job that waits for the copy, then runs `then`; a copy that failed is the job's error, reported by the queue. */
const afterCopy =
  (copied: Promise<{ error: unknown } | null>, then: () => unknown): (() => Promise<void>) =>
  async () => {
    const failed = await copied;
    if (failed) throw failed.error; // reported by the queue, as any job's error
    await then();
  };

/** Starts the copy while the key or click is being handled (a browser allows it only then, ADR 144), then says so in turn. */
export function copyNow<N extends string>(
  d: Pick<SectionDeps, 'post'> & { copy: Copy; toast: (message: string) => void },
  text: string,
  done: string,
  name: JobName<N>,
): void {
  d.post(
    afterCopy(started(d.copy, text), () => d.toast(done)),
    name,
  );
}

/**
 * [CMD-64] ADR 144 Amendment 1: the dispatch of a command marked `copies`, the one place that copies for one: called by the
 * store's entry points (a menu's or a control's run, a key, a palette pick) while the key or click is handled.
 */
export function createCommandCopies(d: {
  registry: Pick<CommandRegistry, 'get' | 'available' | 'isBound' | 'commandForKeys'>;
  copy: Copy;
  enqueue: Runner['enqueue'];
  context: (t: Target) => CommandContext;
  runNow: JobRun;
}) {
  /**
   * A command that copies, on `target`: its text, read from the target as it is now, copied now; its job, `turn`, then runs
   * it in turn and says so. One not offered now copies nothing, and its job says why (the registry's refusal). Undefined
   * for a command that doesn't copy, which its caller queues as any other.
   */
  function copied(
    command: AnyCommand | undefined,
    target: Target,
    turn: (id: BareCommandId) => Promise<void> | void,
  ): Promise<void> | undefined {
    if (!command?.copies) return undefined;
    const id = command.id as BareCommandId; // its key, its pick and its item run it as it is: it takes no arguments
    const ctx = d.context(target);
    const text = d.registry.available(ctx).includes(command) ? command.copies(ctx) : null;
    const job = () => turn(id);
    return d.enqueue(text === null ? job : afterCopy(started(d.copy, text), job), id);
  }
  /** The command run in its turn, as its caller runs one. */
  const ranBy = (target: Target, by: RunBy) => (id: BareCommandId) => d.runNow(id, { target, by });
  return {
    /** A command by its id, run from a menu or a control. */
    run: (id: CommandId, target: Target, by: RunBy) => copied(d.registry.get(id), target, ranBy(target, by)),
    /** [CMD-51] A command picked in the palette: copied now, then `turn`, the palette's own way to run a pick, in turn. */
    pick: (id: CommandId, target: Target, turn: () => Promise<void> | void) =>
      copied(d.registry.get(id), target, () => turn()),
    /** A key that runs a command that copies on `target` now ([CMD-51]: among the commands the screen takes). */
    key: (keys: string, target: Target, takes: (c: AnyCommand) => boolean) =>
      d.registry.isBound(keys, (c) => c.copies !== undefined && takes(c))
        ? copied(d.registry.commandForKeys(keys, d.context(target), takes), target, ranBy(target, 'key'))
        : undefined,
  };
}
