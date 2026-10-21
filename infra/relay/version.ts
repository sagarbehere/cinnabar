// [SYNC-23] What the relay says it speaks (ADR 153): Evolu's protocol version, and the @evolu/common it pins, so a
// deploy of the web app can warn before it ships a build that won't sync with this relay (`scripts/lib/deploy-web.ts`).
export interface EvoluVersion {
  readonly protocol: number;
  readonly evolu: string;
}

/**
 * The Evolu a package speaks: `protocol`, its own @evolu/common's `protocolVersion` (each passes the one it resolves:
 * R-190), and the version its `package.json` pins: the relay's (`relay.ts`), or the app's when the web app is deployed.
 */
export const evoluVersion = (packageJson: { dependencies: Record<string, string> }, protocol: number): EvoluVersion => {
  const evolu = packageJson.dependencies['@evolu/common'];
  if (!evolu) throw new Error('package.json names no @evolu/common');
  return { protocol, evolu };
};
