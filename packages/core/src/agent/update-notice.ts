// ADR 253 decision 4: the agent's feed, the one file that says which agent release is newest. `release:agent` writes it
// and the agent's update check reads it, both through this module, so the two can't disagree on its form. It holds the
// version alone: whatever else a person reads of a release (its page, its link) the agent builds itself, so nothing the
// feed says reaches a client's model but a version checked to be one.
import { isRecord } from '@cinnabar/filter';
import { DAY_MS, instantMs, isInstant } from '../clock';
import { parsedJson } from '../json';
import { isNewerVersion, isVersion, linkPage } from '../updates';

/** [AGENT-46] The feed's name in a release's files. */
export const FEED_NAME = 'agent-latest.json';

/** [AGENT-46] The feed's text for `version`. */
export const feedText = (version: string): string => `${JSON.stringify({ version })}\n`;

/** ADR 253 decision 2: an agent release's tag is this and its version (`agent-v0.1.0`), apart from the app's `v0.11.0`. */
export const AGENT_TAG_PREFIX = 'agent-v';

/** [AGENT-46] Where the feed is asked for: on the project's website, which forwards it to the newest release's feed. */
export const AGENT_FEED_PATH = '/agent/latest.json';

/** [AGENT-46] The feed's address on the project's `website` (`project-links.json`'s). */
export const agentFeedAddress = (website: string): string => linkPage(website, AGENT_FEED_PATH);

/** [AGENT-46] The feed of the release of `version`, where the website's forward points: a file of the release on GitHub, the project's `source`. */
export const agentFeedTarget = (source: string, version: string): string =>
  linkPage(source, `/releases/download/${AGENT_TAG_PREFIX}${version}/${FEED_NAME}`);

/**
 * [AGENT-46] The version a feed's `text` names: a JSON object whose `version` is a version (three numbers); anything
 * else, null. Nothing else of the text is kept, so no other words of it can reach a client.
 */
export function feedVersion(text: string): string | null {
  const read = parsedJson(text)?.value;
  if (!isRecord(read)) return null;
  const { version } = read;
  return typeof version === 'string' && isVersion(version) ? version : null;
}

/** [AGENT-46] A newer agent the check found: its version, and its release's page, which the agent builds itself. */
export interface AgentUpdate {
  version: string;
  page: string;
}

/** [AGENT-46] The page of the agent's release of `version`, built from the project's `source`, never taken from the feed. */
export const agentReleasePage = (source: string, version: string): string =>
  linkPage(source, `/releases/tag/${AGENT_TAG_PREFIX}${version}`);

/** [AGENT-46] What the check keeps between runs: when it last asked, and the newest version a good answer named, with when it was read. */
export interface UpdateCheck {
  checked: string | null;
  latest: { version: string; read: string } | null;
}

/** [AGENT-46] An installation that never checked. */
export const NEVER_CHECKED: UpdateCheck = { checked: null, latest: null };

/** [AGENT-46] The kept check's file text for `check`. */
export const updateCheckText = (check: UpdateCheck): string => `${JSON.stringify(check)}\n`;

/**
 * [AGENT-46] The kept check's `text` read tolerantly: a file it can't read (damaged, a newer version's) counts as never
 * checked, each part on its own, so one unreadable part loses nothing else.
 */
export function readUpdateCheck(text: string): UpdateCheck {
  const read = parsedJson(text)?.value;
  if (!isRecord(read)) return NEVER_CHECKED;
  const { checked, latest } = read;
  const found =
    isRecord(latest) &&
    typeof latest['version'] === 'string' &&
    isVersion(latest['version']) &&
    isInstant(latest['read'])
      ? { version: latest['version'], read: latest['read'] }
      : null;
  return { checked: isInstant(checked) ? checked : null, latest: found };
}

/**
 * [AGENT-46] Whether a check is due at `now`: never checked, a day or more since the last, or the last dated after now
 * (the clock set back: waiting for it would wait as long as it was set back).
 */
export function checkDue(check: UpdateCheck, now: string): boolean {
  if (check.checked === null) return true;
  const since = instantMs(now) - instantMs(check.checked);
  return since >= DAY_MS || since < 0;
}

/**
 * [AGENT-46] What a check at `now` leaves: asked, whatever came of it (at most one request a day); the version a good
 * answer (`version`) named, kept with when it was read; a failed one (null) keeps the last good answer.
 */
export const afterCheck = (check: UpdateCheck, version: string | null, now: string): UpdateCheck => ({
  checked: now,
  latest: version === null ? check.latest : { version, read: now },
});

/** [AGENT-46] The newer agent the kept check names, against this agent's version `mine`; null when none is newer (one installed since included). */
export function updateFound(check: UpdateCheck, mine: string, source: string): AgentUpdate | null {
  const version = check.latest?.version;
  return version !== undefined && isNewerVersion(version, mine)
    ? { version, page: agentReleasePage(source, version) }
    : null;
}

/** [AGENT-46] The sentence `status` and `get_context` say of a newer agent. */
export const agentUpdateText = (update: AgentUpdate): string =>
  `A newer agent is out: ${update.version}. Get it from ${update.page}, and update with its install.sh install.`;
