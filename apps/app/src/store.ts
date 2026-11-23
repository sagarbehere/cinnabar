// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]). Each layer is built in its own file beside this one, in the order below.
import type { CommandId } from '@cinnabar/core';
import { connectAbove } from './store-connect';
import { deviceSection, settingsSection } from './store-device';
import { dragSection, entrySection, menuSection, pickerSection } from './store-editing';
import { storeFoundation } from './store-foundation';
import { commandSection, listSection, selectionSection } from './store-list';
import type { AppOptions } from './store-options';
import { startStore } from './store-start';
import { storeSurface } from './store-surface';
import { measuredLocalState, measuredNotifier, measuredStorage } from './job-measure';
import { measureOf } from './state/wakes';

export async function createAppStore(given: AppOptions) {
  // ADR 223: on iOS, what each job waits on is measured: the storage and the notifier every module is handed, timed
  const measure = measureOf(given.wakes);
  const o: AppOptions = {
    ...given,
    storage: measuredStorage(given.storage, measure),
    localState: measuredLocalState(given.localState, measure),
    notifier: measuredNotifier(given.notifier, measure),
  };
  // ADR 159: each module after everything it calls, so nothing reads or runs before it is built.
  const f = await storeFoundation(o, measure);
  const list = listSection(o, f);
  const sel = selectionSection(o, { f, list }, offersNow); // the panes' `offersNow`, below the commands
  const cmd = commandSection(o, { f, list, sel });
  /** [UI-103] R-425: whether the registry offers a command on what is selected now, as the palette and the menus ask it: the panes' Repeat row. */
  function offersNow(id: CommandId): boolean {
    return cmd.commandsOn(cmd.now()).includes(id);
  }
  const below = { f, list, sel, cmd };
  const edit = entrySection(below);
  const menu = menuSection(o, { ...below, edit });
  const pick = pickerSection(o, { ...below, edit, menu });
  const drag = dragSection(o, below);
  const dev = deviceSection(o, { f, list, sel, menu });
  const set = settingsSection(o, { f, list, cmd, edit, menu, dev });
  const sections = { ...below, edit, menu, pick, drag, dev, set };
  connectAbove(o, sections);
  // ADR 159 decision 4: start-up is the queue's first job.
  const typing = await startStore(o, sections);
  const surface = storeSurface(o, { ...sections, typing });
  return {
    ...surface,
    // ADR 223: the measure hears the page hidden and shown, as iOS freezes a hidden app's job
    pageHidden: () => (measure.hidden(), surface.pageHidden()),
    pageShown: () => (measure.shown(), surface.pageShown()),
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;
