// [SYNC-19] The hosts a `ws://` relay may name. A module of its own with no imports: every build's policy reads it
// (`scripts/lib/csp.ts`), and Vite loads its config with Node, which can't take a package imported by its name.

/**
 * This machine only; anywhere else the connection is encrypted (`wss://`). Not `[::1]`: a CSP source can't name an
 * IPv6 address, and `localhost` reaches it too. Every build's policy allows these (`scripts/lib/csp.ts`).
 */
export const THIS_MACHINE_HOSTS = ['localhost', '127.0.0.1'] as const;
