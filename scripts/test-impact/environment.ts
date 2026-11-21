// ADR 066: what the machine did during a full run that can slow tests without being a regression.
// On the Mac, Playwright's WebKit sometimes logs a simulated fault (its networking process rejects a
// message from a page), and macOS spends tens of seconds writing each report (2026-10-10 measurements).
import { readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** `ExcUserFault_com.apple.WebKit.Networking.Development-2026-10-10-231530.ips`: the fault's local time is in the name. */
const FAULT = /^ExcUserFault_com\.apple\.WebKit[\w.]*-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})\.ips$/;

/** The times (ms) of the WebKit faults among these report names that fall between `from` and `to`. */
export function webkitFaultsBetween(names: readonly string[], from: number, to: number): number[] {
  return names
    .map((n) => FAULT.exec(n))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) =>
      new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime(),
    )
    .filter((t) => t >= from && t <= to)
    .sort((a, b) => a - b);
}

/** macOS's report folder, or an empty list where there is none (Linux). */
export function reportNames(dir = join(homedir(), 'Library/Logs/DiagnosticReports')): string[] {
  try {
    return readdirSync(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

/** What the full run says about WebKit's faults during it, or null when there were none. */
export function faultNote(faults: readonly number[], slowerWebkit: boolean): string | null {
  if (faults.length === 0) return null;
  const at = faults.map((t) => new Date(t).toTimeString().slice(0, 8)).join(', ');
  const cost = slowerWebkit ? ': the SLOWER WebKit tests above may be their cost, not a regression' : '';
  return `WebKit logged ${faults.length} internal fault${faults.length === 1 ? '' : 's'} during this run (${at})${cost} (ADR 066).`;
}
