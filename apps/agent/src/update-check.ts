// [AGENT-46] ADR 253 decision 4: the running service's check for a newer agent. At most once a day it asks the feed's
// address on the project's website, following `https:` forwards alone, reading at most 4 KB, and keeps what a good
// answer named in the installation's folder (its state folder: on Linux the service's writable state directory). The
// rules (when it is due, what it keeps, the words) are core's (`update-notice.ts`); the request, the timer and the file
// are here. It never updates the agent, and never logs what the feed answered.
import { existsSync, readFileSync } from 'node:fs';
import {
  afterCheck,
  agentFeedAddress,
  checkDue,
  feedVersion,
  NEVER_CHECKED,
  readUpdateCheck,
  updateCheckText,
  updateFound,
  type AgentUpdate,
  type UpdateCheck,
} from '@cinnabar/core/agent';
import { AGENT_COMMAND, AGENT_VERSION, type ProjectLinks } from '@cinnabar/core/app-info';
import { createSerialQueue, type Clock } from '@cinnabar/core';
import { failureKind } from '@cinnabar/storage/failure-words';
import { writePrivateFile } from './folder';

/** [AGENT-46] The most of an answer the check reads: the feed is a few bytes. */
export const FEED_MAX_BYTES = 4096;
/** [AGENT-46] How long a request may take, forwards included. */
const FEED_TIMEOUT_MS = 10_000;
/** [AGENT-46] The most forwards followed: the website's one to GitHub, and GitHub's to its file store. */
export const FEED_MAX_FORWARDS = 5;
/** [AGENT-46] How often the service looks whether a check is due (one is, a day after the last). */
const CHECK_LOOK_EVERY_MS = 60 * 60 * 1000;

/** Why a check failed, in words that hold nothing of the answer. */
export type FeedFailure =
  | 'no answer'
  | 'a forward that isn’t https'
  | 'a forward it can’t read'
  | 'too many forwards'
  | 'an answer that isn’t 200'
  | 'an answer longer than 4 KB'
  | 'an answer that isn’t the feed';

/** The request the check makes: the web's `fetch`, given in tests. */
export type FeedFetch = (address: string, init: RequestInit) => Promise<Response>;

/** The answer's body, if it holds no more than `FEED_MAX_BYTES`; null past that, read no further. */
async function boundedText(answer: Response): Promise<string | null> {
  if (!answer.body) return '';
  const reader = answer.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > FEED_MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** What one request came to: a forward to follow, or the check's outcome. */
type Step = { forward: string } | { version: string } | { failed: FeedFailure; error?: unknown };

/** [AGENT-46] One request of the check, at `at`: never following a forward itself, reading at most `FEED_MAX_BYTES`. */
async function askOnce(at: string, o: { fetch: FeedFetch; version: string; signal: AbortSignal }): Promise<Step> {
  let answer: Response;
  let text: string | null;
  try {
    answer = await o.fetch(at, {
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'user-agent': `${AGENT_COMMAND}/${o.version}` },
      signal: o.signal,
    });
    if (answer.status !== 200) await answer.body?.cancel(); // a forward's or a refusal's body is never read
    text = answer.status === 200 ? await boundedText(answer) : null;
  } catch (error) {
    return { failed: 'no answer', error }; // the network, the time limit: the caller logs it by its kind
  }
  const next = answer.headers.get('location');
  if (answer.status >= 300 && answer.status < 400 && next !== null) {
    const forward = URL.parse(next, at);
    return forward === null ? { failed: 'a forward it can’t read' } : { forward: forward.href };
  }
  if (answer.status !== 200) return { failed: 'an answer that isn’t 200' };
  if (text === null) return { failed: 'an answer longer than 4 KB' };
  const version = feedVersion(text);
  return version === null ? { failed: 'an answer that isn’t the feed' } : { version };
}

/**
 * [AGENT-46] Asks `address` for the feed: `https:` forwards alone, at most `FEED_MAX_FORWARDS`, within
 * `FEED_TIMEOUT_MS`, sending nothing of the account and nothing identifying but `User-Agent: cinnabar-agent/<version>`.
 * The version the feed names, or why there is none; `error` is a request that got no answer, for the log by its kind.
 */
export async function askFeed(
  address: string,
  o: { fetch: FeedFetch; version: string; timeoutMs?: number },
): Promise<{ version: string } | { failed: FeedFailure; error?: unknown }> {
  const signal = AbortSignal.timeout(o.timeoutMs ?? FEED_TIMEOUT_MS);
  let at = address;
  for (let forwards = 0; ; forwards++) {
    if (URL.parse(at)?.protocol !== 'https:') return { failed: 'a forward that isn’t https' };
    const step = await askOnce(at, { fetch: o.fetch, version: o.version, signal });
    if (!('forward' in step)) return step;
    if (forwards >= FEED_MAX_FORWARDS) return { failed: 'too many forwards' };
    at = step.forward;
  }
}

/** [AGENT-46] The kept check in `path`: never checked when there is none, or it can't be read. */
export const keptCheck = (path: string): UpdateCheck =>
  existsSync(path) ? readUpdateCheck(readFileSync(path, 'utf8')) : NEVER_CHECKED;

/** [AGENT-46] The newer agent the check kept in `path`, for this build's `links`; null when none, or with no website or source. */
export function keptUpdate(path: string, links: ProjectLinks | null): AgentUpdate | null {
  if (!links?.website || !links.source) return null;
  return updateFound(keptCheck(path), AGENT_VERSION, links.source);
}

/**
 * [AGENT-46] Starts the service's checks: one at once if due, then a look each `everyMs`. Nothing when the build names no
 * website or source (a fork's, or run from the repository), and no request while `on()` is false (`updates off`).
 * `current` is the newer agent kept, while the check is on; `stop` ends the looks and waits for a check under way.
 */
export function startUpdateChecks(o: {
  path: string;
  links: ProjectLinks | null;
  on: () => boolean;
  clock: Clock;
  log: { warn: (message: string, data?: unknown) => void };
  fetch: FeedFetch;
  everyMs?: number;
}): { current: () => AgentUpdate | null; stop: () => Promise<void> } {
  const website = o.links?.website;
  if (!website || !o.links?.source) return { current: () => null, stop: () => Promise.resolve() };
  const address = agentFeedAddress(website);
  // one look at a time: a look that outlasts the interval is never overlapped by the next
  const queue = createSerialQueue({
    report: (error) => o.log.warn('The check for a newer agent couldn’t be kept.', { error: failureKind(error) }),
  });
  const look = async () => {
    if (!o.on()) return;
    const kept = keptCheck(o.path);
    const now = o.clock.now();
    if (!checkDue(kept, now)) return;
    // the time first, so at most one request a day whatever comes of it: no request when it can't be kept
    writePrivateFile(o.path, updateCheckText(afterCheck(kept, null, now)));
    const answer = await askFeed(address, { fetch: o.fetch, version: AGENT_VERSION });
    if ('failed' in answer)
      return o.log.warn('The check for a newer agent failed.', {
        reason: answer.failed,
        ...(answer.error === undefined ? {} : { error: failureKind(answer.error) }),
      });
    writePrivateFile(o.path, updateCheckText(afterCheck(kept, answer.version, now)));
  };
  const next = () => queue.post(look, 'the check for a newer agent');
  next();
  const timer = setInterval(next, o.everyMs ?? CHECK_LOOK_EVERY_MS);
  timer.unref();
  return {
    current: () => (o.on() ? keptUpdate(o.path, o.links) : null),
    stop: async () => {
      clearInterval(timer);
      await queue.settled();
    },
  };
}
