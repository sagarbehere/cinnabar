// [DATA-42] [UI-98] Time zones as the app names them: a zone's whole name, and the home time zone's choices.
import { currentZoneName, ZONE_RENAMES } from '@cinnabar/core';

/** A zone's id as shown, its parts' underscores as spaces: `America/New_York` → "America/New York". */
export const zoneName = (zone: string): string => zone.replaceAll('_', ' ');

/** One of the home time zone's choices: the zone stored, what the picker says, and a renamed zone's older name. */
export interface ZoneChoice {
  zone: string;
  label: string;
  /** [DATA-42] Its older name, which a platform may still list: shown beside it, so typing either finds it. */
  formerly?: string;
}

/** Each current zone name's older one, from core's table. */
const FORMERLY: ReadonlyMap<string, string> = new Map(Object.entries(ZONE_RENAMES).map(([old, now]) => [now, old]));

/**
 * [DATA-42] The home time zone's choices, each zone once by its current name (`currentZoneName`): this device's zone
 * first, marked, then the current one when `zones` (this device's, `deviceZones`) doesn't name it (a zone another
 * device knows), then `zones` in their order.
 */
export function homeZoneChoices(deviceZone: string, current: string | null, zones: readonly string[]): ZoneChoice[] {
  const device = currentZoneName(deviceZone);
  const order = [device, ...(current === null ? [] : [currentZoneName(current)]), ...zones.map(currentZoneName)];
  return [...new Set(order)].map((zone) => {
    const formerly = FORMERLY.get(zone);
    return {
      zone,
      label: zone === device ? `${zoneName(zone)} (this device)` : zoneName(zone),
      ...(formerly ? { formerly: zoneName(formerly) } : {}),
    };
  });
}
