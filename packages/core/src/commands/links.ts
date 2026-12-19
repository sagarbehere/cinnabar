// [CMD-64] ADR 250 decision 18, ADR 144 Amendment 1: *Copy link*, a command that copies: the selected task's address in
// the apps, `cinnabar://task/<id>` ([UI-124]), the web app's too (the owner, 2026-12-19: one form). The app's dispatch
// copies it while the key or click is handled; the command's run, in its turn, says so.
import { taskAddress } from '../task-address';
import { notEditing, type Add } from './kit';

/** [CMD-64] What *Copy link* says once its copy is done. */
export const LINK_COPIED = 'Link copied';

export function addLinkCommands(add: Add): void {
  add({
    id: 'task.copyLink',
    title: 'Copy link',
    lingers: false, // it changes nothing
    keys: [{ keys: 'Alt+C', when: notEditing }], // ⌘⌥C and ⌘⇧C are the browsers' inspector and console
    when: (ctx) => ctx.selection.length === 1,
    copies: (ctx) => {
      const [id] = ctx.selection;
      return id === undefined ? null : taskAddress(id);
    },
    run: async (ctx) => ctx.notify({ type: 'unchanged', message: LINK_COPIED }), // no undo step: nothing changed
  });
}
