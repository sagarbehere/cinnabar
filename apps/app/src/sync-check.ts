// [SYNC-24] ADR 185: when the app asks for a sync check, so a connection that died without closing (a Mac asleep, a
// network changed) is found: Evolu's worker sends nothing while idle, and rebuilds a connection only for a request left
// unanswered. A check when the app is shown again, when the browser is back online, and every `SYNC_CHECK_MS` while
// shown (`whileShown`, R-306).
import { SYNC_CHECK_MS, whileShown, type Timers } from '@cinnabar/ui/logic';
import type { PageLife } from './page-life';

export function startSyncChecks(d: { life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden' | 'onOnline'>; timers: Timers; check: () => void }): void {
  const checks = whileShown({ timers: d.timers, life: d.life, everyMs: SYNC_CHECK_MS, run: d.check, onShown: 'always' });
  d.life.onOnline(checks.runNow); // hidden: the check comes when it is shown
}
