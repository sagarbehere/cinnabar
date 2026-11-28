// The shapes the Settings and Help screens are drawn from: the app builds them, the components bind them.
import type { CodeSentence } from '@cinnabar/core';
import type { PropertyType, PropId, PropKey } from '@cinnabar/filter';
import type { HelpSubpage } from './about';
import type { IconName } from './icons';

/** [UI-64] Settings' sections, in their tabs' order, with their names. */
export const SETTINGS_SECTIONS = [
  ['general', 'General'],
  ['notifications', 'Notifications'],
  ['views', 'Views'],
  ['properties', 'Properties'],
  ['tags', 'Tags'],
  ['data', 'Data'],
  ['sync', 'Sync'],
] as const;
/** [UI-64] One of Settings' sections. */
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number][0];
/** [UI-87] Settings' screens on the phone (D74), each over the one before: its sections, one section, a list's item over it (R-279). */
const SETTINGS_PHONE_SCREENS = ['sections', 'section', 'panel'] as const;
/** [UI-87] Which of Settings' screens is on top on the phone. */
export type SettingsPhoneScreen = (typeof SETTINGS_PHONE_SCREENS)[number];
/** [UI-87] How many of Settings' screens are under this one: what Back closes one by one. */
export const settingsScreensUnder = (s: SettingsPhoneScreen): number => SETTINGS_PHONE_SCREENS.indexOf(s);
/** [UI-87] The screen under this one, Back's; none under its sections. */
export function settingsScreenUnder(s: Exclude<SettingsPhoneScreen, 'sections'>): SettingsPhoneScreen;
export function settingsScreenUnder(s: SettingsPhoneScreen): SettingsPhoneScreen | undefined;
export function settingsScreenUnder(s: SettingsPhoneScreen): SettingsPhoneScreen | undefined {
  return SETTINGS_PHONE_SCREENS[settingsScreensUnder(s) - 1];
}

/** [UI-23] The sync dialog's pages (ADR 139): the two ways, then the relay and the phrase, or the join page. */
export type SyncPage = 'choose' | 'relay' | 'phrase' | 'join';
/** [UI-80] Add a device's pages: the warning, then the code or the words (ADR 146). */
export type AddDevicePage = 'warning' | 'code' | 'words';

/** [UI-60] Help's pages in their order, with their titles; `diagnostics` only where the log is written ([UI-116]), `about` last ([UI-117]). */
const HELP_PAGES = [
  ['creating', 'Creating tasks'], // [UI-71] what a new user needs first (ADR 041)
  ['syntax', 'Filter syntax'],
  ['keys', 'Keyboard shortcuts'],
  ['diagnostics', 'Diagnostics'],
  ['about', 'About'],
] as const;
/** [UI-60] One of Help's pages. */
export type HelpPageKey = (typeof HELP_PAGES)[number][0];
/** [UI-60] A page Help offers, with its title. */
export type HelpPage = readonly [HelpPageKey, string];

/** [UI-87] Help's screens on the phone, each over the one before, as Settings' are: its list of pages, then a page. */
const HELP_PHONE_SCREENS = ['pages', 'page'] as const;
/** [UI-87] Which of Help's screens is on top on the phone. */
export type HelpPhoneScreen = (typeof HELP_PHONE_SCREENS)[number];
/** [UI-87] How many of Help's screens are under this one: what Back closes one by one. */
export const helpScreensUnder = (s: HelpPhoneScreen): number => HELP_PHONE_SCREENS.indexOf(s);
/** [UI-87] [UI-117] How many of Help's screens are under the top one: its phone screen's, one more for a page under a page. */
export const helpDepth = (s: HelpPhoneScreen, subpage: boolean): number => helpScreensUnder(s) + (subpage ? 1 : 0);
/** [UI-87] The screen under this one, Back's; none under the list of pages. */
export const helpScreenUnder = (s: HelpPhoneScreen): HelpPhoneScreen | undefined =>
  HELP_PHONE_SCREENS[helpScreensUnder(s) - 1];

/** [UI-117] Each page under one of Help's pages: the page it is under, and its title. */
export const HELP_SUBPAGES: Readonly<Record<HelpSubpage, { under: HelpPageKey; title: string }>> = {
  licence: { under: 'about', title: 'Licence' },
  openSource: { under: 'about', title: 'All open-source licences' },
};

/**
 * [UI-60] The pages Help offers: the keyboard shortcuts' only where a keyboard may come ([UI-86]: not in the phone's
 * arrangement, as core's `help.shortcuts` isn't offered there), Diagnostics only where the log is written ([UI-116]),
 * About last everywhere ([UI-117]). The one decision: the store and the screen both ask it.
 */
export const offeredHelpPages = (o: { phone: boolean; diagnostics: boolean }): readonly HelpPage[] =>
  HELP_PAGES.filter(([k]) => (k === 'keys' ? !o.phone : k === 'diagnostics' ? o.diagnostics : true));

/** [UI-60] The page Help shows: the one asked for while it is offered, else the first offered (Creating tasks). */
export const shownHelpPage = (asked: HelpPageKey, offered: readonly HelpPage[]): HelpPageKey =>
  offered.some(([k]) => k === asked) ? asked : offered[0]![0];

/** [UI-58] One view in Settings → Views' list. */
export interface SettingsView {
  id: string;
  name: string;
  /** The filter as the header's pill shows it. */
  summary: string;
  builtin: boolean;
  /** [VIEW-01] ADR 228: its icon, as the sidebar draws it. */
  icon: IconName;
  /** [VIEW-02] A built-in this version knows: it can be reset, and Restore brings it back (`builtinSeedOf`, R-176). */
  known: boolean;
  pinned: boolean;
  /** [CMD-45] Its ⌘ number as shown, when it has one. */
  key?: string | undefined;
  /** [CMD-62] Your view's sidebar group, by name ("Saved views" for none); none for a built-in view. */
  group?: string | undefined;
  /** [CMD-62] Whether *Move view up* and *down* are offered for it, in Settings' list. */
  moves: { up: boolean; down: boolean };
}
/** Each sidebar group of your views, then the built-in ones. */
export interface SettingsViewGroup {
  /** [UI-58] The sidebar group's id: an item of the list; null for Saved views and the built-in views, headings only. */
  id: string | null;
  name: string;
  /** [UI-58] Its views' ⌘ numbers ("⌘5–7"), when they have any. */
  jumps?: string | undefined;
  /** [CMD-62] Whether *Move sidebar group up* and *down* are offered for it. */
  moves: { up: boolean; down: boolean };
  /** The built-in views' group. */
  builtin?: boolean | undefined;
  views: SettingsView[];
}

/** [PROP-03] A property in Settings → Properties. */
export interface EditableProperty {
  id: PropId;
  key: PropKey;
  name: string;
  type: PropertyType;
  options: { id: string; label: string; color?: string }[];
  show_as_chip: boolean;
  /** [PROP-13] What "Show as a chip by default" does, naming the views that choose their own (core's `chipDefaultNote`). */
  chipNote: string;
  inherited: boolean;
  /** [PROP-23] Whether `P` sets this property (core's `propertyForP`). */
  setWithP: boolean;
  /** [PROP-22] Set when the key breaks [DATA-26]: why, and that a rename fixes it. */
  problem?: string;
  /** [DATA-12] Why its stored options or default value can't be read (ADR 124 decision 7); editing its options writes them again. */
  unreadable?: string;
}
export interface PropertyUsageInfo {
  tasks: number;
  views: readonly string[];
  /** Tasks per option id. */
  optionCounts: Record<string, number>;
}
export interface TypePreview {
  type: PropertyType;
  values: number;
  failures: number;
  safe: boolean;
  /** [PROP-08] Views whose raw SQL reads the key, when the stored form changes. */
  rawSql: CodeSentence | null;
  /** [VIEW-18] ADR 212: the views grouped by the property, which a type that isn't a choice makes need repair. */
  grouped: CodeSentence | null;
}
