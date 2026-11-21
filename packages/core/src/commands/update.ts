// [UI-81] The update banner's two buttons (ADR 147 decision 6), in the palette only while a version waits: this
// device's, so no undo step.
import { device, onlyWhen, stays, uiCommand, type Add } from './kit';

export function addUpdateCommands(add: Add): void {
  add(
    onlyWhen(
      (ctx) => ctx.update !== undefined,
      stays(uiCommand('app.update', 'Reload to update', undefined, (ctx) => device(ctx).reloadToUpdate())),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.update === 'waiting',
      stays(uiCommand('app.hideUpdate', 'Hide the update notice', undefined, (ctx) => device(ctx).hideUpdate())),
    ),
  );
}
