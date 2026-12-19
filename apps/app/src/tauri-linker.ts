// [UI-124] The shell's linker (ADR 250 decision 18): tauri-plugin-deep-link, which macOS and iOS hand a `cinnabar://`
// address to. The address that launched the app is read once (`getCurrent`); the plugin keeps it for the process, so a
// reload of the page (Join's, the system ending its process) would read it again: the page's session keeps a mark that
// it was read. Those opened while the app runs come as the plugin's event (`onOpenUrl`), heard first, so none is missed
// between the two (one opened in that moment may be read twice, which opens the same task again).
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import type { Host } from './host';
import type { Linker } from './linker';

/** The page's session's mark that the launch's address was read (`sessionStorage`, kept across the page's reloads). */
const LAUNCH_READ_KEY = 'cinnabar:launch-address-read';

/** The page's session storage as the linker uses it, or none where the page has none (`reload.ts`' `pageSession`). */
type Session = () => Pick<Storage, 'getItem' | 'setItem'> | null;

/** This device's linker: the shell's, where the host offers one; none in a browser, which never reads the session. */
export const deviceLinker = (host: Pick<Host, 'links'>, session: Session): Linker | null =>
  host.links ? tauriLinker(session) : null;

function tauriLinker(session: Session): Linker {
  return {
    onOpen: async (opened) => {
      await onOpenUrl((urls) => urls.forEach(opened));
      const page = session(); // a shell's webview has one; without it no mark is kept, and a reload opens it again
      if (page && page.getItem(LAUNCH_READ_KEY) !== null) return; // a reload of this launch's page: its address was opened
      page?.setItem(LAUNCH_READ_KEY, '1');
      ((await getCurrent()) ?? []).forEach(opened);
    },
  };
}
