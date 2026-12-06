// [VIEW-07] [VIEW-02] How a view is laid out, the forms a stored one may take: its layout and how it lays out its tree.

/** [VIEW-07] How a view is shown: a list, the only layout; a later one widens this with its control. */
const LAYOUTS = ['list'] as const;
export type Layout = (typeof LAYOUTS)[number];
/** ADR 250 decision 11: layouts core could store before they went, which this version reads as a list. */
const RETIRED_LAYOUTS = ['board', 'calendar'];
/** [VIEW-02] How a view lays out its tree: anything else stored reads as the default. */
export const HIERARCHY_MODES = ['context', 'flat'] as const;

/** ADR 250 decision 11: the layouts and the hierarchy modes this version has; absent reads as the default. */
export const knownLayout = (stored: unknown): boolean =>
  stored === null || [...LAYOUTS, ...RETIRED_LAYOUTS].includes(stored as string);
export const knownHierarchyMode = (stored: unknown): boolean =>
  stored === null || (HIERARCHY_MODES as readonly unknown[]).includes(stored);
