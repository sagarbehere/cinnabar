// [AGENT-42] [SYNC-13] The Node every shipped service runs on: the version `.nvmrc` pins (a test holds them equal) and the
// SHA-256 of each download a package takes, from nodejs.org's `SHASUMS256.txt` for that version. A Node upgrade changes
// the version and every hash here, and the relay's copy in `infra/relay/stage.sh`, which runs on a server without the
// repository (`tests/integration/node-version.test.ts` holds its hashes to these).

/** A system and processor Node publishes a build for, as its download names it. */
export type NodePlatform = 'darwin-arm64' | 'linux-x64' | 'linux-arm64';

export const NODE_VERSION = '24.24.0';

/** `node-v<version>-<platform>.tar.xz`'s SHA-256, by platform. */
export const NODE_SHA256: Readonly<Record<NodePlatform, string>> = {
  'darwin-arm64': 'b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960',
  'linux-x64': 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
  'linux-arm64': '1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31',
};

/** The download's file name, and where nodejs.org serves it. */
export const nodeDownload = (platform: NodePlatform) => {
  const file = `node-v${NODE_VERSION}-${platform}.tar.xz`;
  return { file, url: `https://nodejs.org/dist/v${NODE_VERSION}/${file}`, sha256: NODE_SHA256[platform] };
};
