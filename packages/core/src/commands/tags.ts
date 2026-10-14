// Settings → Tags' commands and showing a tag's tasks ([UI-65], [UI-66], [CMD-35], ADR 038): rename (a merge only when
// chosen, ADR 077 R10), delete, show.
import { CoreError } from '../context';
import { deleteTag, renameTag, type RenamedTag } from '../operations/tags';
import { plural } from '../plural';
import { tagUsage } from '../tags';
import { normalizeTagOrThrow } from '../tasks';
import { ui, type Add } from './kit';
import type { CommandContext } from './registry';
import { undoable } from './undoable';

export function addTagCommands(add: Add): void {
  const taskCount = async (ctx: CommandContext, tag: string) => {
    const n = (await tagUsage(ctx.core)).find((u) => u.tag === tag)?.tasks ?? 0;
    return plural(n, 'task', 'tasks');
  };
  add<{ tag: string } | undefined>({
    id: 'tag.show',
    title: 'Show tag…',
    // [CMD-35] [UI-66] Its tasks: All tasks, quick-filtered to the tag.
    run: async (ctx, args) => (args === undefined ? ui(ctx).openPicker('show-tag') : ui(ctx).showTag(args.tag)),
  });
  add<{ from: string; to: string; merge?: boolean }>({
    id: 'tag.rename',
    title: 'Rename tag',
    palette: false,
    // [UI-65] On every task that has it; into an existing tag, it merges only when asked (the panel's "Merge into" button).
    run: async (ctx, { from, to, merge }) => {
      const label = `Renamed #${from} to #${normalizeTagOrThrow(to)} · ${await taskCount(ctx, from)}`;
      let result = { renamed: true } as RenamedTag;
      await undoable(ctx, label, async (tx) => void (result = await renameTag(tx, ctx.core, { from, to, merge })));
      // ADR 077 R10: the tag appeared after the panel offered a plain rename (from sync); nothing was written.
      if ('needsConfirmation' in result) throw new CoreError(`#${result.needsConfirmation.into} exists now. Press Merge to merge into it.`);
    },
  });
  add<{ tag: string }>({
    id: 'tag.delete',
    danger: true,
    title: 'Delete tag',
    palette: false,
    run: async (ctx, { tag }) => {
      const label = `Deleted #${tag} from ${await taskCount(ctx, tag)}`; // [UI-65]
      await undoable(ctx, label, (tx) => deleteTag(tx, ctx.core, { tag }));
    },
  });
}

/** [UI-65] The tag panel's count: "5 tasks, 2 of them done". */
export const tagUsageText = (usage: { tasks: number; done: number }): string =>
  `${plural(usage.tasks, 'task', 'tasks')}${usage.done ? `, ${usage.done} of them done` : ''}`;

/** [UI-65] The Delete box's confirming button: "Delete #work from 5 tasks". */
export const deleteTagTitle = (tag: string, tasks: number): string => `Delete #${tag} from ${plural(tasks, 'task', 'tasks')}`;
