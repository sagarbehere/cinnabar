/** Spec IDs as text: one pattern for every script that reads them (R-41). */

/** The areas of docs/spec; an ID is `[AREA-NN]`. */
const AREAS = ['DATA', 'FILT', 'INV', 'VIEW', 'DROP', 'TREE', 'PROP', 'CMD', 'UI', 'SYNC', 'AGENT', 'EXP'] as const;

const AREA_ALT = AREAS.join('|');
/** One `[AREA-NN]`; group 1 is the ID without brackets. */
export const SPEC_ID = `\\[((?:${AREA_ALT})-\\d{2})\\]`;

/** Every spec ID in a text, in order, without brackets. */
export const specIdsIn = (text: string): string[] => [...text.matchAll(new RegExp(SPEC_ID, 'g'))].map((m) => m[1] as string);
