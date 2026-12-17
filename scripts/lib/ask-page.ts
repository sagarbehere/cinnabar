// A script's one way to ask a web address (a relay's version, the agent's feed, Node's download, a local server): within
// a time, following redirects, never from a cache, and a failure said by its kind and code (`failureKind`: `TypeError ←
// Error (ENOTFOUND)`), never Node's bare "fetch failed".
import { failureKind } from '../../packages/storage/src/failure-words';

/** How long a question to a page may take: a small answer (a version, a feed) from a server that is up. */
const PAGE_ASK_MS = 10_000;

/** What an address answered: its status and body, or why there was no answer. */
export type PageAnswer<T = string> = { status: number; body: T } | { error: string };

/** The body as text, which most answers are. */
const asText = (response: Response) => response.text();

/** Asks `url`, reading its body by `read` (its text, unless given), within `timeoutMs`: reading the body counts too. */
export async function askPage<T = string>(
  url: string | URL,
  o: { timeoutMs?: number; read?: (response: Response) => Promise<T> } = {},
): Promise<PageAnswer<T>> {
  const read = o.read ?? (asText as unknown as (response: Response) => Promise<T>);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(o.timeoutMs ?? PAGE_ASK_MS),
    });
    return { status: response.status, body: await read(response) };
  } catch (e) {
    return { error: failureKind(e) };
  }
}
