// [UI-112] Help → Removing from this Mac (ADR 211, D171): deleting the Mac app leaves its data, so the page says how
// to remove everything. The content is data here; its test checks each command it names against the registry.
import { APP_DISPLAY_NAME, BUNDLE_ID } from './app-info';

/** One step: text with `code` in backticks, and the folders it names, each its own line. */
export interface RemovalStep {
  text: string;
  paths?: readonly string[];
}

export const MAC_REMOVAL_INTRO = `Moving ${APP_DISPLAY_NAME} to the Trash leaves your tasks and its other data on this Mac. To remove everything, in this order:`;

export const MAC_REMOVAL_STEPS: readonly RemovalStep[] = [
  {
    text: 'Keep your tasks first, if you want them. With sync on, they stay on your relay and your other devices; otherwise, Settings → Data → “Export all data (JSON)”.',
  },
  { text: 'Settings → Data → “Erase this device’s data…”, which deletes your tasks from this Mac.' },
  { text: `Quit ${APP_DISPLAY_NAME}, and move it from Applications to the Trash.` },
  {
    text: 'In Finder, choose Go → Go to Folder…, and move each of these folders to the Trash:',
    paths: ['WebKit', 'Caches', 'Application Support'].map((dir) => `~/Library/${dir}/${BUNDLE_ID}`),
  },
  {
    text: `Open Keychain Access, search for \`${BUNDLE_ID}\`, and delete the item it finds: it holds this Mac’s recovery phrase.`,
  },
];

export const MAC_REMOVAL_AGAIN = `Installed again without these steps, ${APP_DISPLAY_NAME} opens your account as it was.`;
