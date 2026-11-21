// The data commands: [EXP-01] export, [EXP-07] import, [UI-40] asking a browser to keep the data (ADR 148), and
// [CMD-53] erasing this device's data (ADR 176).
import { exportData } from '../export';
import { importingText, runImport } from './import';
import { device, onlyWhen, stays, ui, uiCommand, type Add } from './kit';

export function addDataCommands(add: Add): void {
  add({
    id: 'data.export',
    title: 'Export all data (JSON)',
    run: async (ctx) => ctx.notify({ type: 'export', file: await exportData(ctx.core) }),
  });
  add({
    id: 'data.import',
    title: 'Import data (JSON)',
    palette: false,
    working: importingText, // [EXP-10] ADR 182
    run: runImport, // [EXP-07] one undo step (ADR 063)
  });
  // [UI-40] Only in a browser, and while the browser doesn't yet keep the data (ADR 148); this device's, so no undo step.
  add(
    onlyWhen(
      (ctx) => ctx.keepData !== undefined && ctx.keepData !== 'protected',
      stays(uiCommand('data.protect', 'Protect data in this browser', undefined, (ctx) => device(ctx).protectData())),
    ),
  );
  add({
    id: 'data.erase',
    title: 'Erase this device’s data…',
    danger: true,
    screen: 'stays',
    // [UI-93] It asks first; the question's *Erase* runs it again, `confirmed`. This device's, so no undo step.
    run: async (ctx, args) => (args?.confirmed ? device(ctx).eraseData() : ui(ctx).askErase()),
  });
}
