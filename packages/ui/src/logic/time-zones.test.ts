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
      { zone: 'Asia/Kolkata', label: 'Asia/Kolkata', formerly: 'Asia/Calcutta' },
      { zone: 'America/New_York', label: 'America/New York' },
    ]);
    // a zone stored by its older name (another platform's) is the same choice as its current one
    expect(homeZoneChoices('Europe/Stockholm', 'Asia/Calcutta', zones).map((c) => c.zone)).toEqual([
      'Europe/Stockholm',
      'Asia/Kolkata',
      'America/New_York',
    ]);
    expect(homeZoneChoices('Europe/Stockholm', 'Pacific/Apia', zones).map((c) => c.zone)).toEqual([
      'Europe/Stockholm',
      'Pacific/Apia', // another device's, which this list lacks
      'Asia/Kolkata',
      'America/New_York',
    ]);
    expect(homeZoneChoices('Asia/Kolkata', 'Asia/Kolkata', zones).map((c) => c.zone)).toEqual(zones);
  });

  it('[DATA-42] a platform that lists zones by their older names (Chromium): each by its current name, the older beside it', () => {
    const chromium = ['Asia/Calcutta', 'Europe/Kiev', 'Europe/Stockholm'];
    expect(homeZoneChoices('Asia/Calcutta', 'Asia/Calcutta', chromium)).toEqual([
      { zone: 'Asia/Kolkata', label: 'Asia/Kolkata (this device)', formerly: 'Asia/Calcutta' },
      { zone: 'Europe/Kyiv', label: 'Europe/Kyiv', formerly: 'Europe/Kiev' },
      { zone: 'Europe/Stockholm', label: 'Europe/Stockholm' },
    ]);
  });
});
