// [UI-117] ADR 235 decision 7: opening one of the project's links (Help → About): in a browser, a new tab, which knows
// nothing of this page; in a native app, the shell's `open_link`, which hands it to the system's browser or mail and
// opens only `https:` and `mailto:` addresses.
import { invoke } from '@tauri-apps/api/core';
import type { Host } from './host';

/**
 * A browser hands a mail to its mail app by going to the address, which leaves the page where it is (a new tab for it
 * would stay blank); a web page opens in a new tab.
 */
export function linkOpener(
  host: Pick<Host, 'shellLinks'>,
  w: Pick<Window, 'open'> & { location: Pick<Location, 'assign'> },
): (url: string) => Promise<void> {
  if (host.shellLinks) return (url) => invoke('open_link', { url });
  return async (url) => {
    if (url.startsWith('mailto:')) w.location.assign(url);
    else w.open(url, '_blank', 'noopener,noreferrer');
  };
}
