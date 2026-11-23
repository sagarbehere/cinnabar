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
import { heardHiding, measuredLocalState, measuredNotifier, measuredStorage, measureFor } from './job-measure';
import { slowJobLogger } from './state/wakes';
import { collectTrace, evoluEventsSince } from '@cinnabar/storage/evolu/web';
import { TRACE_COLLECT_MS } from '@cinnabar/ui/logic';

export async function createAppStore(given: AppOptions) {
  // ADR 223, ADR 226: what each job waits on, measured where something listens (a slow job's line on iOS, a dev build's
  // ceilings): the storage, this device's values and the notifier every module is handed, timed
  const measure = measureFor([
    slowJobLogger(given.wakes, evoluEventsSince, () => collectTrace(TRACE_COLLECT_MS)),
    given.jobCosts,
  ]);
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
  return heardHiding(storeSurface(o, { ...sections, typing }), measure); // ADR 223
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;
