import { describe, expect, it } from 'vitest';
import { faultNote, reportNames, webkitFaultsBetween } from './environment';

// ADR 066: WebKit's own faults during a full run, to explain a SLOWER WebKit test.

describe('WebKit faults during a run (ADR 066)', () => {
  it('reads the local time from the report name, keeps those in the run, in order, and ignores other reports', () => {
    const names = [
      'ExcUserFault_com.apple.WebKit.Networking.Development-2026-10-10-231530.ips',
      'ExcUserFault_com.apple.WebKit.Networking.Development-2026-10-10-230023.ips',
      'ExcUserFault_com.apple.WebKit.Networking.Development-2026-10-10-220000.ips', // before the run
      'Firefox-2026-10-10-231000.ips',
      'ExcUserFault_com.apple.WebKit.Networking.Development-2026-10-10-231530.ips.synced', // not a report
    ];
    const from = new Date(2026, 9, 10, 23, 0, 0).getTime();
    const to = new Date(2026, 9, 10, 23, 20, 0).getTime();
    expect(webkitFaultsBetween(names, from, to)).toEqual([
      new Date(2026, 9, 10, 23, 0, 23).getTime(),
      new Date(2026, 9, 10, 23, 15, 30).getTime(),
    ]);
  });

  it('says how many and when, and that a SLOWER WebKit test may be their cost; nothing without faults', () => {
    const t = new Date(2026, 9, 10, 23, 15, 30).getTime();
    expect(faultNote([], true)).toBeNull();
    expect(faultNote([t], false)).toBe('WebKit logged 1 internal fault during this run (23:15:30) (ADR 066).');
    expect(faultNote([t, t], true)).toBe(
      'WebKit logged 2 internal faults during this run (23:15:30, 23:15:30): the SLOWER WebKit tests above may be their cost, not a regression (ADR 066).',
    );
  });

  it('finds no reports where there is no report folder (the Linux VPS)', () => {
    expect(reportNames('/nonexistent/DiagnosticReports')).toEqual([]);
  });
});
