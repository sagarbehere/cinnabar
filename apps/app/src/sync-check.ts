// [SYNC-24] ADR 189 decision 2 (the owner, 2026-11-03): a sync check when the app is shown again (opened from the
// background, unhidden, a Mac woken), so the "Synced" time it shows is fresh when looked at: Evolu's pings keep the
// connection alive but don't count as an answer ([UI-76]). Evolu replaces a dead connection itself; no timer here.
import type { PageLife } from './page-life';

export function checkWhenShown(d: { life: Pick<PageLife, 'onShown'>; check: () => void }): void {
  d.life.onShown(d.check);
}
