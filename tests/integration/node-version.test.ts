import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NODE_SHA256, NODE_VERSION } from '../../scripts/lib/node-pin';
import { REPO_ROOT } from '../../scripts/lib/paths';

// Node is pinned in six places, each held here to `.nvmrc`: `.node-version`, both `engines` ranges, the agent's downloads
// (`scripts/lib/node-pin.ts`) and the relay's `infra/relay/stage.sh`, which keeps its own copy beside the hashes of that
// version's download, since it runs from a folder copied to the server without the repository.
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const NODE = read('.nvmrc').trim();
const engines = (path: string) => (JSON.parse(read(path)) as { engines: { node: string } }).engines.node;

describe('one Node version (R-188)', () => {
  it('.node-version, both engines ranges and the relay’s staged Node are .nvmrc’s', () => {
    expect(NODE).toMatch(/^\d+\.\d+\.\d+$/);
    expect(read('.node-version').trim()).toBe(NODE);
    expect(engines('package.json')).toBe(`>=${NODE} <${Number(NODE.split('.')[0]) + 1}`);
    expect(engines('infra/relay/package.json')).toBe(`>=${NODE}`);
    expect(/^NODE_VERSION=(\S+)$/m.exec(read('infra/relay/stage.sh'))?.[1]).toBe(NODE);
    expect(NODE_VERSION).toBe(NODE); // the agent's downloads' (scripts/lib/node-pin.ts)
  });

  it('[AGENT-42] the relay’s staged Node checks the same hashes as the agent’s downloads, for the same files', () => {
    const stage = read('infra/relay/stage.sh');
    expect(stage).toContain('tarball="node-v$NODE_VERSION-linux-$arch.tar.xz"');
    const relay = Object.fromEntries([...stage.matchAll(/\[(x64|arm64)\]=([0-9a-f]{64})/g)].map((m) => [m[1], m[2]]));
    expect(relay).toEqual({ x64: NODE_SHA256['linux-x64'], arm64: NODE_SHA256['linux-arm64'] });
  });
});
