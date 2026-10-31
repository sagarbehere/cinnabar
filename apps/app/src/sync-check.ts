// [SYNC-24] ADR 185: when the app asks for a sync check, so a connection that died without closing (a Mac asleep, a
// network changed) is found: Evolu's worker sends nothing while idle, and rebuilds a connection only for a request left
// unanswered. A check when the app is shown again, when the browser is back online, and every `SYNC_CHECK_MS` while shown.
import { SYNC_CHECK_MS, type Timers } from '@cinnabar/ui/logic';
import type { PageLife } from './page-life';

export function startSyncChecks(d: { life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden' | 'onOnline'>; timers: Timers; check: () => void }): void {
  let timer: unknown = null;
  const stop = () => {
    if (timer !== null) d.timers.clear(timer);
    timer = null;
  };
  /** The next check `SYNC_CHECK_MS` from now, while shown: a check now restarts the wait. */
  const next = () => {
    stop();
    if (d.life.shown()) timer = d.timers.set(checkNow, SYNC_CHECK_MS);
  };
  function checkNow() {
    d.check();
    next();
  }
  d.life.onShown(checkNow);
  d.life.onOnline(() => {
    if (d.life.shown()) checkNow(); // hidden: the check comes when it is shown
  });
  d.life.onHidden(stop);
  next();
}
