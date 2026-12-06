// [DATA-42] [UI-98] Time zones as the app names them: a zone's whole name, and the home time zone's choices.

/** A zone's id as shown, its parts' underscores as spaces: `America/New_York` → "America/New York". */
export const zoneName = (zone: string): string => zone.replaceAll('_', ' ');

/** One of the home time zone's choices: the zone stored, what the picker says. */
export interface ZoneChoice {
  zone: string;
  label: string;
}

/**
 * [DATA-42] The home time zone's choices: this device's zone first, marked, then the current one when the platform's
 * list doesn't name it (an alias, or a zone another device knows), then the platform's zones in their order, each once.
 * An alias and its canonical name (`Asia/Calcutta`, `Asia/Kolkata`) stay two choices, as the platform lists them.
 */
export function homeZoneChoices(deviceZone: string, current: string | null, zones: readonly string[]): ZoneChoice[] {
  const order = [deviceZone, ...(current === null ? [] : [current]), ...zones];
  return [...new Set(order)].map((zone) => ({
    zone,
    label: zone === deviceZone ? `${zoneName(zone)} (this device)` : zoneName(zone),
  }));
}
