// [UI-117] Help → About's list and its *Built with* (ADR 235 decision 4, the owner's layout B): what each row says and
// opens, from the project's links (`project-links.json`); a link left out is no row.
import { plural } from '@cinnabar/core';
import type { OpenSourceList, ProjectLinks } from '@cinnabar/core/app-info';

/** [UI-117] Help's pages under one of its pages, each opened from it: About's *Licence* and *All open-source licences*. */
export type HelpSubpage = 'licence' | 'openSource';

/** [UI-117] One of the project's links (ADR 235 decision 5). */
export type ProjectLink = keyof ProjectLinks;

/** A row of About's list: the command it runs (its title the row's label), and what it opens, in short, at its end. */
export interface AboutRow {
  command: 'help.licence' | 'help.source' | 'help.support' | 'help.website';
  value: string;
}

/** [UI-117] The licence, by the name About's row gives it: not plain AGPL, so the row says so (the page says which). */
export const LICENCE_NAME = 'AGPL 3.0 + exception';

/** A web address as a row shows it: its host and path, without the scheme, "www." or a closing slash. */
const linkText = (url: string): string => {
  const { hostname, pathname } = new URL(url);
  return `${hostname.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}`;
};

/** [UI-117] About's list in its order: *Licence*, then *Source code*, *Support* and *Website* where the project has each. */
export function aboutRows(links: ProjectLinks): AboutRow[] {
  return [
    { command: 'help.licence', value: LICENCE_NAME },
    ...(links.source ? [{ command: 'help.source', value: linkText(links.source) } as const] : []),
    ...(links.support ? [{ command: 'help.support', value: links.support } as const] : []),
    ...(links.website ? [{ command: 'help.website', value: linkText(links.website) } as const] : []),
  ];
}

/** [UI-117] ADR 235 decision 7: the address a link opens: the support address as `mailto:`; none where the project hasn't it. */
export function linkAddress(links: ProjectLinks, link: ProjectLink): string | null {
  const value = links[link];
  return value && link === 'support' ? `mailto:${value}` : value;
}

/** [UI-117] A project the app is built on most: its name, its licence in words, and the npm packages it ships as (none: SQLite, inside Evolu's). */
export interface BuiltWith {
  name: string;
  licence: string;
  packages: readonly string[];
}

/**
 * [UI-117] *Built with*, in About's order; each licence held to its packages' own by `about.test.ts`. SQLite, which
 * Evolu ships compiled, is in the public domain.
 */
export const BUILT_WITH: readonly BuiltWith[] = [
  { name: 'Evolu', licence: 'MIT', packages: ['@evolu/common', '@evolu/web'] },
  { name: 'SQLite', licence: 'public domain', packages: [] },
  { name: 'Vue', licence: 'MIT', packages: ['vue'] },
  { name: 'Tauri', licence: 'MIT or Apache 2.0', packages: ['@tauri-apps/api'] },
  {
    name: 'Newsreader, Instrument Sans and JetBrains Mono',
    licence: 'OFL',
    packages: ['@fontsource/newsreader', '@fontsource/instrument-sans', '@fontsource/jetbrains-mono'],
  },
];

/** [UI-117] *Built with* as its line reads: "Evolu (MIT) · SQLite (public domain) · …". */
export const builtWithText = (list: readonly BuiltWith[] = BUILT_WITH): string =>
  list.map((b) => `${b.name} (${b.licence})`).join(' · ');

/** [UI-117] *All open-source licences*' first line: how many packages (one under two licences' texts counted once) and distinct texts it lists. */
export function openSourceCount(list: OpenSourceList): string {
  const packages = new Set(
    [...list.groups.flatMap((g) => g.packages), ...list.unfiled].map((p) => `${p.name}@${p.version}`),
  );
  return `${plural(packages.size, 'package', 'packages')}, ${plural(list.groups.length, 'licence text', 'licence texts')}.`;
}
