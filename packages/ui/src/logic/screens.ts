// The shapes the Settings and Help screens are drawn from: the app builds them, the components bind them.
import type { PropId, PropKey } from '@cinnabar/filter';
import type { PropertyType } from '@cinnabar/filter';

/** [UI-64] Settings' sections, in their tabs' order. */
export type SettingsSection = 'general' | 'views' | 'properties' | 'tags' | 'data' | 'sync';
/** [UI-87] Which of Settings' screens is on top on the phone (D74): its sections, one section, or a list's item over it. */
export type SettingsPhoneScreen = 'sections' | 'section' | 'panel';

/** [UI-23] The sync dialog's pages (ADR 139): the two ways, then the relay and the phrase, or the join page. */
export type SyncPage = 'choose' | 'relay' | 'phrase' | 'join';
/** [UI-80] Add a device's pages: the warning, then the code or the words (ADR 146). */
export type AddDevicePage = 'warning' | 'code' | 'words';

/** [UI-60] Help's pages. */
export type HelpPageKey = 'creating' | 'syntax' | 'keys';

/** [UI-58] One view in Settings → Views' list. */
export interface SettingsView {
  id: string;
  name: string;
  /** The filter as the header's pill shows it. */
  summary: string;
  builtin: boolean;
  /** [VIEW-02] A built-in this version knows: it can be reset, and Restore brings it back (`builtinSeedOf`, R-176). */
  known: boolean;
  pinned: boolean;
  /** Where it sits in the sidebar: "in the “Projects” group", or its jump key as shown (Mod+2). */
  where?: string | undefined;
}
/** Each sidebar group of your views, then the built-in ones. */
export interface SettingsViewGroup {
  name: string;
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
  rawSql: string | null;
}
