// [AGENT-42] [AGENT-43] Where each part of the agent sits in a download, and so in an installed copy: the packaging lays
// a download out by it (`scripts/lib/agent-package.ts`) and the installer copies and runs what it names.
import { AGENT_COMMAND } from '@cinnabar/core/app-info';

/** The download's parts, relative to its folder. */
export const DOWNLOAD_LAYOUT = {
  node: 'node/bin/node',
  agent: `app/${AGENT_COMMAND}.mjs`,
  /** The installer, a bundle of its own holding only the install's modules and the names. */
  installer: 'app/install.mjs',
  /** What runs it, after checking the download: `apps/agent/install.sh`. */
  installScript: 'install.sh',
  /** How to install and use it, for a stranger: `apps/agent/README.md`. */
  readme: 'README.md',
  /** The target the download was made for, which `install.sh` compares with the machine. */
  target: 'target',
  /** Evolu's loader looks at `../native/<target>/evolu.node` from its own module, which is the agent's bundle. */
  sqlite: (evoluTarget: string) => `native/${evoluTarget}/evolu.node`,
  /** The folders an install copies, each whole: Node, the bundles, the SQLite. */
  program: ['node', 'app', 'native'],
} as const;
