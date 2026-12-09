// [AGENT-42] ADR 250 decision 11: which build the agent is, and the project's links, compiled into a download by its
// bundle (`scripts/lib/agent-package.ts` defines both); none when it runs from the repository (`npm run agent`).
import {
  AGENT_VERSION,
  MCP_SERVER_NAME,
  versionText,
  type BuildFacts,
  type ProjectLinks,
} from '@cinnabar/core/app-info';

declare const __AGENT_BUILD__: BuildFacts | undefined;
declare const __AGENT_LINKS__: ProjectLinks | undefined;

/** The build, as the download's bundle was made; null run from the repository. */
const BUILD: BuildFacts | null = typeof __AGENT_BUILD__ === 'undefined' ? null : __AGENT_BUILD__;
/** The project's links (`project-links.json`), as the bundle was made; null run from the repository. */
export const AGENT_LINKS: ProjectLinks | null = typeof __AGENT_LINKS__ === 'undefined' ? null : __AGENT_LINKS__;

/** [AGENT-42] The version line `help` and the log's first line say: "Version 0.1.0 · Build 2600 (<its commit>)". */
export const AGENT_VERSION_TEXT = versionText(AGENT_VERSION, BUILD);

/**
 * [AGENT-42] What the service says of itself in MCP's server information: its name, version and build, and where its
 * source is, as the AGPL asks of a program people use over a network.
 */
export function serverInfo(build: BuildFacts | null = BUILD, links: ProjectLinks | null = AGENT_LINKS) {
  return {
    name: MCP_SERVER_NAME,
    version: AGENT_VERSION,
    description: versionText(AGENT_VERSION, build),
    ...(links?.source ? { websiteUrl: links.source } : {}),
  };
}
