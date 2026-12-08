// [AGENT-42] [SYNC-13] The Node every shipped service runs on: the version `.nvmrc` pins (a test holds them equal) and the
// SHA-256 of each download a package takes, from nodejs.org's `SHASUMS256.txt` for that version. A Node upgrade changes
// the version and every hash here, and the relay's copy in `infra/relay/stage.sh`, which runs on a server without the
// repository (`tests/integration/node-version.test.ts` holds its hashes to these).

/** A system and processor Node publishes a build for, as its download names it. */
export type NodePlatform = 'darwin-arm64' | 'linux-x64' | 'linux-arm64';

export const NODE_VERSION = '24.21.0';

/** `node-v<version>-<platform>.tar.xz`'s SHA-256, by platform. */
export const NODE_SHA256: Readonly<Record<NodePlatform, string>> = {
  'darwin-arm64': '6239d4cf92d864487ec8cd3615038f7b67e7f58b77b21cd2f09ea9fbd68065fe',
  'linux-x64': 'fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6',
  'linux-arm64': '6ad1325edbdb5649c379b75a237147a666c95d4f9ae8d340fef2d1575d289ad2',
};

/** The download's file name, and where nodejs.org serves it. */
export const nodeDownload = (platform: NodePlatform) => {
  const file = `node-v${NODE_VERSION}-${platform}.tar.xz`;
  return { file, url: `https://nodejs.org/dist/v${NODE_VERSION}/${file}`, sha256: NODE_SHA256[platform] };
};
