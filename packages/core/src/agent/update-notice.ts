// ADR 253 decision 4: the agent's feed, the one file that says which agent release is newest. `release:agent` writes it
// and the agent's update check reads it, both through this module, so the two can't disagree on its form. It holds the
// version alone: whatever else a person reads of a release (its page, its link) the agent builds itself, so nothing the
// feed says reaches a client's model but a version checked to be one.
import { parsedJson } from '../json';
import { isVersion, websitePage } from '../updates';

/** [AGENT-46] The feed's name in a release's files. */
export const FEED_NAME = 'agent-latest.json';

/** [AGENT-46] The feed's text for `version`. */
export const feedText = (version: string): string => `${JSON.stringify({ version })}\n`;

/** ADR 253 decision 2: an agent release's tag is this and its version (`agent-v0.1.0`), apart from the app's `v0.11.0`. */
export const AGENT_TAG_PREFIX = 'agent-v';

/** [AGENT-46] Where the feed is asked for: on the project's website, which forwards it to the newest release's feed. */
export const AGENT_FEED_PATH = '/agent/latest.json';

/** [AGENT-46] The feed's address on the project's `website` (`project-links.json`'s). */
export const agentFeedAddress = (website: string): string => websitePage(website, AGENT_FEED_PATH);

/** [AGENT-46] The feed of the release of `version`, where the website's forward points: a file of the release on GitHub, the project's `source`. */
export const agentFeedTarget = (source: string, version: string): string =>
  `${source.replace(/\/+$/, '')}/releases/download/${AGENT_TAG_PREFIX}${version}/${FEED_NAME}`;

/**
 * [AGENT-46] The version a feed's `text` names: a JSON object whose `version` is a version (three numbers); anything
 * else, null. Nothing else of the text is kept, so no other words of it can reach a client.
 */
export function feedVersion(text: string): string | null {
  const read = parsedJson(text)?.value;
  if (typeof read !== 'object' || read === null || Array.isArray(read)) return null;
  const { version } = read as { version?: unknown };
  return typeof version === 'string' && isVersion(version) ? version : null;
}
