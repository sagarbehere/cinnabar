/** The Playwright projects that run in WebKit (ADR 174): the full run's WebKit handling (faults, kept traces) covers both. */
const WEBKIT_PROJECTS: readonly string[] = ['webkit', 'phone'];
export const inWebKit = (project: string): boolean => WEBKIT_PROJECTS.includes(project);
