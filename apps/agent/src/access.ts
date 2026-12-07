// [AGENT-19] ADR 250 decision 21: who may call the service. Every request carries a token the installation holds; its
// `Host` is this machine's own address on the service's port, or a host the installation lists (a tunnel's public name);
// an `Origin`, when there is one, is listed; and on a listed public host only a token marked remote is taken. Nothing
// else decides: a proxy's `X-Forwarded-*` is never read. Checked before the request's body is read.
import type { AgentSettings, TokenEntry } from './settings';
import { tokenOf } from './tokens';

/** What the check reads of a request: its headers as Node gives them (lower-case names). */
interface RequestHeaders {
  host?: string | undefined;
  origin?: string | undefined;
  authorization?: string | undefined;
}

/** [AGENT-19] Why a request is refused: its HTTP status, a reason for the log, and the words of its answer. */
export interface AccessRefusal {
  status: 401 | 403 | 421 | 503;
  reason: 'settings' | 'host' | 'origin' | 'token' | 'remote';
  text: string;
}

/** The addresses that are this machine: the service listens on 127.0.0.1 alone ([AGENT-01]); `localhost` names it too. */
const LOCAL_NAMES = new Set(['127.0.0.1', 'localhost']);

/** A `Host` header's name (lower case) and port, or null for one that isn't a plain `name[:port]`. */
function hostParts(host: string): { name: string; port: number | null } | null {
  const match = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/.exec(host.trim().toLowerCase());
  if (!match) return null;
  return { name: match[1] as string, port: match[2] === undefined ? null : Number(match[2]) };
}

/** [AGENT-19] A host as the installation lists it, or why not: a name, without a scheme, port, path or trailing dot. */
export function hostProblem(text: string): string | null {
  const parts = hostParts(text);
  return parts && parts.port === null && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(parts.name) && !LOCAL_NAMES.has(parts.name)
    ? null
    : 'A host is a public name such as agent.example.com: no scheme, port or path.';
}

/** [AGENT-19] An origin as the installation lists it, or why not: `https://name` (or `http://`), exactly as browsers send it. */
export function originProblem(text: string): string | null {
  const ok = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(text) && !text.endsWith('.');
  return ok
    ? null
    : 'An origin is a scheme and a host, such as https://claude.ai: lower case, no path or trailing slash.';
}

/** Whether `host` reaches this service: its own address on its port, or a listed public name on HTTPS's. */
function hostKind(host: string | undefined, settings: AgentSettings, port: number): 'local' | 'listed' | null {
  const parts = host === undefined ? null : hostParts(host);
  if (!parts) return null;
  if (LOCAL_NAMES.has(parts.name)) return parts.port === port ? 'local' : null;
  const listed = settings.hosts.some((h) => h.toLowerCase() === parts.name);
  return listed && (parts.port === null || parts.port === 443) ? 'listed' : null;
}

const refusal = (status: AccessRefusal['status'], reason: AccessRefusal['reason'], text: string): AccessRefusal => ({
  status,
  reason,
  text,
});

/**
 * [AGENT-19] The token a request may act as, or why it is refused. `settings` is null while the settings file can't be
 * read: then every request is refused, so a token removed just before the file was damaged never comes back.
 */
export function checkAccess(
  headers: RequestHeaders,
  settings: AgentSettings | null,
  port: number,
): { token: TokenEntry } | AccessRefusal {
  if (!settings) return refusal(503, 'settings', 'The agent’s settings can’t be read: see its log.');
  const kind = hostKind(headers.host, settings, port);
  if (!kind) return refusal(421, 'host', 'This host isn’t one the agent answers.');
  if (headers.origin !== undefined && !settings.origins.includes(headers.origin))
    return refusal(403, 'origin', 'This origin isn’t one the agent answers.');
  const bearer = /^Bearer (\S+)$/.exec(headers.authorization?.trim() ?? '');
  const token = bearer ? tokenOf(settings, bearer[1] as string) : null;
  if (!token) return refusal(401, 'token', 'A token the agent holds is needed: Authorization: Bearer <token>.');
  if (kind === 'listed' && !token.remote)
    return refusal(403, 'remote', 'This token isn’t marked remote, so it can’t be used through a public host.');
  return { token };
}
