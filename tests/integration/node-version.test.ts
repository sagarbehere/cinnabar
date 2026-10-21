import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

// R-188: Node is pinned in five places; `.nvmrc` is the source. `infra/relay/stage.sh` keeps its own copy, beside the
// hashes of that version's download, since it runs from a folder copied to the server without the repo (D24).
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
  });
});
