// [AGENT-42] ADR 047's amendment: the repository's root, and the files of it the agent's download carries or its making
// reads. A module with nothing but Node's own imports, so the modules that make a download need none of the tooling's
// (`paths.ts`), and `paths.ts` derives what ships from outside a `src` from them (`shippedFromOutsideSrc`).
import { resolve } from 'node:path';

/** The repository's root, which every script reads and runs from. */
export const REPO_ROOT = resolve(import.meta.dirname, '../..');

/** The agent's app folder: its download's install script and README are copied from here (`agent-package.ts`). */
export const AGENT_DIR = 'apps/agent';
/**
 * Those two files, as the download's layout names them (`DOWNLOAD_LAYOUT`'s `installScript` and `readme`; a test holds
 * them equal): written here, as ESLint's config loads `paths.ts` in Node, which can't resolve the agent's module.
 */
export const AGENT_SHIPPED = ['install.sh', 'README.md'] as const;
/** [AGENT-43] The Mac service app's launcher, compiled into every Mac download (`agent-service-app.ts`), relative to the repository. */
export const AGENT_LAUNCHER_SOURCE = `${AGENT_DIR}/mac-service/launcher.c`;
/** The project's own licence and its exception, as the repository has them: every agent download carries them. */
export const PROJECT_LICENCES = ['LICENSE', 'LICENSE-APP-STORE-EXCEPTION.md'] as const;
/** [UI-117] ADR 235 decision 5 (amended 2026-11-26): the file of the project's links, at the root, compiled into the app and the agent (`build-info.ts`). */
export const LINKS_FILE = 'project-links.json';
/** [AGENT-43] The Mac app's icon, the one `npm run icons` makes: the service's app shows it (`agent-service-app.ts`). */
export const SERVICE_ICON = 'apps/app/src-tauri/icons/icon.icns';

/** The module that makes the agent's downloads: what it imports, outside a `src`, makes a download too. */
export const DOWNLOAD_MAKER = 'scripts/lib/agent-package.ts';

/** [AGENT-42] What the download's making reads from the repository, each by its name above: product code, as it ships. */
export const DOWNLOAD_READS: readonly string[] = [
  ...AGENT_SHIPPED.map((f) => `${AGENT_DIR}/${f}`),
  AGENT_LAUNCHER_SOURCE,
  ...PROJECT_LICENCES,
  LINKS_FILE,
  SERVICE_ICON,
];
