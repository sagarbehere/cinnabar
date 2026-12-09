import { AGENT_VERSION } from '@cinnabar/core/app-info';
import { describe, expect, it } from 'vitest';
import { AGENT_VERSION_TEXT, serverInfo } from './build';

describe('[AGENT-42] which build the agent says it is', () => {
  it('[AGENT-42] names its version, build and source in MCP’s server information', () => {
    const links = { source: 'https://example.org/cinnabar', website: null, support: null };
    expect(serverInfo({ kind: 'commit', count: 2600, hash: '4df3c51', modified: false }, links)).toEqual({
      name: 'cinnabar',
      version: AGENT_VERSION,
      description: `Version ${AGENT_VERSION} · Build 2600 (4df3c51)`,
      websiteUrl: 'https://example.org/cinnabar',
    });
  });

  it('[AGENT-42] a fork with no source link names none; run from the repository, it is a development build', () => {
    expect(serverInfo(null, { source: null, website: null, support: null })).toEqual({
      name: 'cinnabar',
      version: AGENT_VERSION,
      description: `Version ${AGENT_VERSION} · Development`,
    });
    expect(AGENT_VERSION_TEXT).toBe(`Version ${AGENT_VERSION} · Development`);
  });
});
