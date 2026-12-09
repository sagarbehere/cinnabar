// [UI-81] The update banner's buttons (ADR 147 decision 6; ADR 219 amendment 2), in the palette only while a new version
// is known, each for its kind: this device's, so no undo step.
import { device, onlyWhen, stays, uiCommand, type Add } from './kit';

export function addUpdateCommands(add: Add): void {
  add(
    onlyWhen(
      (ctx) => ctx.update?.next.kind === 'reload',
      stays(uiCommand('app.update', 'Reload to update', undefined, (ctx) => device(ctx).reloadToUpdate())),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.update?.next.kind === 'download',
      stays(
        uiCommand('app.downloadUpdate', 'Download the new version', undefined, (ctx) => device(ctx).downloadUpdate()),
      ),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.update?.banner === 'waiting',
      stays(uiCommand('app.hideUpdate', 'Hide the update notice', undefined, (ctx) => device(ctx).hideUpdate())),
    ),
  );
  // [UI-81] ADR 254 decision 5: the Mac's *Check for updates*, this device's switch (local, so no undo step); not in the
  // palette, as the device's other switches: its row in Settings → General runs them
  add({
    ...stays(
      uiCommand('settings.macUpdatesOn', 'Turn checking for updates on', undefined, (ctx) =>
        device(ctx).setMacUpdates(true),
      ),
    ),
    palette: false,
  });
  add({
    ...stays(
      uiCommand('settings.macUpdatesOff', 'Turn checking for updates off', undefined, (ctx) =>
        device(ctx).setMacUpdates(false),
      ),
    ),
    palette: false,
  });
}
