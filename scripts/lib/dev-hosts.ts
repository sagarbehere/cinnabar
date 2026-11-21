/**
 * The host names the development server answers besides localhost (Vite refuses others): `CINNABAR_DEV_HOSTS`, a
 * comma-separated list (a leading dot admits a domain's every host, `.example.net`); none by default (R-189, Q85).
 * Each machine's own value is set where it runs, never in the code (`docs/README.md`, Commands).
 */
export const devHosts = (env: Readonly<Record<string, string | undefined>>): string[] =>
  (env.CINNABAR_DEV_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);
