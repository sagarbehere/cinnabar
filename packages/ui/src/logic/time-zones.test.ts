import { describe, expect, it } from 'vitest';
import { homeZoneChoices, zoneName } from './time-zones';

describe('time zones as shown ([DATA-42])', () => {
  it('[DATA-42] a zone’s whole name, its underscores as spaces', () => {
    expect(zoneName('America/Argentina/Buenos_Aires')).toBe('America/Argentina/Buenos Aires');
    expect(zoneName('UTC')).toBe('UTC');
  });

  it('[DATA-42] this device’s zone first and marked, the current one kept though the list lacks it, each once', () => {
    const zones = ['Asia/Kolkata', 'Europe/Stockholm', 'America/New_York'];
    expect(homeZoneChoices('Europe/Stockholm', null, zones)).toEqual([
      { zone: 'Europe/Stockholm', label: 'Europe/Stockholm (this device)' },
      { zone: 'Asia/Kolkata', label: 'Asia/Kolkata' },
      { zone: 'America/New_York', label: 'America/New York' },
    ]);
    expect(homeZoneChoices('Europe/Stockholm', 'Asia/Calcutta', zones).map((c) => c.zone)).toEqual([
      'Europe/Stockholm',
      'Asia/Calcutta',
      'Asia/Kolkata',
      'America/New_York',
    ]);
    expect(homeZoneChoices('Asia/Kolkata', 'Asia/Kolkata', zones).map((c) => c.zone)).toEqual(zones);
  });
});
