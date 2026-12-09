// ADR 253 decision 4: the agent's feed, the one file that says which agent release is newest. `release:agent` writes it
// and the agent's update check reads it, both through this module, so the two can't disagree on its form. It holds the
// version alone: whatever else a person reads of a release (its page, its link) the agent builds itself, so nothing the
// feed says reaches a client's model but a version checked to be one.

/** [AGENT-46] The feed's name in a release's files. */
export const FEED_NAME = 'agent-latest.json';

/** [AGENT-46] The feed's text for `version`. */
export const feedText = (version: string): string => `${JSON.stringify({ version })}\n`;
