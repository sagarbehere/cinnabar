// [UI-113] The page shown again on this device: the one place the showing's probe, the trace (ADR 224) and the stuck
// check (ADR 233) are wired together, so each showing sends one probe whoever reads it.
import { timerNow } from '@cinnabar/ui/logic';
import type { Host } from './host';
import type { PageLife } from './page-life';
import { deviceResumeProbe } from './resume-probe';
import { probedShowings } from './showing-probe';
import { deviceStuckReload, type StuckReloadDeps } from './stuck-reload';
import type { WakeShell } from './tauri-wakes';

/**
 * [UI-113] The page shown again on this device: one probe a showing, read by the trace (ADR 224, where there is a log)
 * and the stuck check (ADR 233, in a native app's one window), each registered here and nowhere else.
 */
export function followShowings(
  opened: { ping: () => Promise<number>; unconfirmedWrites: () => number },
  o: {
    host: Pick<Host, 'oneWindow'>;
    /** The page's one wake shell (iOS's; a dev build's kept in memory), or none. */
    wakes: WakeShell | null;
    guards: StuckReloadDeps['guards'];
    lastInput: StuckReloadDeps['lastInput'];
    life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden' | 'hiddenAt'>;
    reload: () => void;
  },
): void {
  const onShowing = probedShowings(o.life, opened.ping, timerNow);
  const trace = deviceResumeProbe(opened, o.wakes, o.life);
  if (trace) onShowing(trace);
  deviceStuckReload(opened, { ...o, onShowing });
}
