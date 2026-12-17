// [AGENT-42] [AGENT-43] Where each part of the agent sits in a download, and so in an installed copy: the packaging lays
// a download out by it (`scripts/lib/agent-package.ts`) and the installer copies and runs what it names.
import { AGENT_COMMAND, AGENT_DISPLAY_NAME } from '@cinnabar/core/app-info';

/** The parts every download's program holds: Node, the bundles, the SQLite. */
const PROGRAM = ['node', 'app', 'native'] as const;
/** [AGENT-43] The Mac's app the service starts from, so that Login Items names it (ADR 259). */
const SERVICE_APP = `${AGENT_DISPLAY_NAME}.app`;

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
  /** [AGENT-43] The Mac's only: the app launchd starts the service from (ADR 259). */
  serviceApp: SERVICE_APP,
  /** [AGENT-43] Its executable, the launcher that runs `node` on `agent` with the arguments it was given. */
  serviceLauncher: `${SERVICE_APP}/Contents/MacOS/${AGENT_COMMAND}-service`,
  /** The folders an install copies, each whole, on Linux. */
  program: PROGRAM,
  /** [AGENT-43] The folders an install copies on the Mac: those and the service's app. */
  macProgram: [...PROGRAM, SERVICE_APP],
} as const;
