// [AGENT-31] ADR 250 decision 1: the installation's tokens. A secret is 32 random bytes, shown once and kept only as its
// SHA-256 (256 random bits need no slow hash: nothing can be guessed from a fast one); a request's is compared with every
// live token's in constant time. Names and ceilings are core's rules (`agentNameProblem`, `typedCeiling`).
import { instantMs } from '@cinnabar/core';
import {
  agentNameKey,
  agentNameProblem,
  typedCeiling,
  DAY_MS,
  DEFAULT_CEILING,
  PRESET_NAMES,
  readPreset,
} from '@cinnabar/core/agent';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { stillListed, type AgentSettings, type TokenEntry } from './settings';

/** What starts every secret, so a leaked one is recognisable in a log or a repository. */
const SECRET_PREFIX = 'cin_';

/** [AGENT-31] A new secret: the prefix and 32 random bytes, base64url. */
const newSecret = (): string => `${SECRET_PREFIX}${randomBytes(32).toString('base64url')}`;

/** [AGENT-31] A secret as the settings keep it. */
export const hashSecret = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');

/** [AGENT-31] The live token whose secret `presented` is, or null; every live token is compared, each in constant time. */
export function tokenOf(settings: AgentSettings, presented: string): TokenEntry | null {
  const hash = Buffer.from(hashSecret(presented), 'hex');
  let found: TokenEntry | null = null;
  for (const token of settings.tokens) {
    if (token.hash === null) continue;
    if (timingSafeEqual(hash, Buffer.from(token.hash, 'hex'))) found = token;
  }
  return found;
}

/** The live tokens' names, which a new name must differ from. */
const liveNames = (settings: AgentSettings): string[] =>
  settings.tokens.filter((t) => t.removed === null).map((t) => t.name);

/** The live token called `name`, names compared as core compares them. */
const liveToken = (settings: AgentSettings, name: string): TokenEntry | undefined =>
  settings.tokens.find((t) => t.removed === null && agentNameKey(t.name) === agentNameKey(name));

/** A preset as typed: its name in any case, or why not, naming the presets. */
function presetOf(typed: string): { preset: string } | { problem: string } {
  const preset = readPreset(typed.trim().toLowerCase());
  if (preset) return { preset };
  return { problem: `A preset is one of ${Object.values(PRESET_NAMES).join(', ')}.` };
}

/** A ceiling as typed, `DEFAULT_CEILING` when none is, or why not. */
function ceilingOf(typed: string | undefined): number | { problem: string } {
  return typed === undefined ? DEFAULT_CEILING : typedCeiling(typed);
}

/** [AGENT-31] What `token add` asks for. */
interface NewToken {
  name: string;
  preset: string;
  ceiling?: string | undefined;
  remote: boolean;
}

/** [AGENT-31] A new token's entry and its secret, shown once; or why it can't be added. */
export function addToken(
  settings: AgentSettings,
  asked: NewToken,
  now: string,
): { entry: TokenEntry; secret: string } | { problem: string } {
  const nameProblem = agentNameProblem(asked.name, liveNames(settings));
  if (nameProblem) return { problem: nameProblem };
  const preset = presetOf(asked.preset);
  if ('problem' in preset) return preset;
  const ceiling = ceilingOf(asked.ceiling);
  if (typeof ceiling !== 'number') return ceiling;
  const secret = newSecret();
  return {
    secret,
    entry: {
      id: randomUUID(),
      name: asked.name.trim(),
      preset: preset.preset,
      ceiling,
      remote: asked.remote,
      hash: hashSecret(secret),
      created: now,
      removed: null,
    },
  };
}

/** [AGENT-31] A change to a live token, as the settings' `withTokenChanged` takes it; or why it can't be made. */
type TokenEdit = { id: string; patch: Partial<TokenEntry> } | { problem: string };

const noToken = (name: string) => ({ problem: `No token is called “${name.trim()}”.` });

/** [AGENT-31] `token set`: a live token's preset, ceiling or remote changed; what isn't asked stays. */
export function changeToken(
  settings: AgentSettings,
  name: string,
  asked: { preset?: string | undefined; ceiling?: string | undefined; remote?: boolean | undefined },
): TokenEdit {
  const token = liveToken(settings, name);
  if (!token) return noToken(name);
  const patch: Partial<TokenEntry> = {};
  if (asked.preset !== undefined) {
    const preset = presetOf(asked.preset);
    if ('problem' in preset) return preset;
    patch.preset = preset.preset;
  }
  if (asked.ceiling !== undefined) {
    const ceiling = ceilingOf(asked.ceiling);
    if (typeof ceiling !== 'number') return ceiling;
    patch.ceiling = ceiling;
  }
  if (asked.remote !== undefined) patch.remote = asked.remote;
  return { id: token.id, patch };
}

/**
 * [AGENT-31] [AGENT-25] `token remove`: refused from now on, its hash gone, its name listed as removed for a day; its
 * name as stored, for the Keychain's item.
 */
export function removeToken(
  settings: AgentSettings,
  name: string,
  now: string,
): { id: string; name: string; patch: Partial<TokenEntry> } | { problem: string } {
  const token = liveToken(settings, name);
  return token ? { id: token.id, name: token.name, patch: { hash: null, removed: now } } : noToken(name);
}

/** A token as the person's undo lists it among several of one name: when it was added, and removed. */
const whenText = (t: TokenEntry): string => `added ${t.created}${t.removed ? `, removed ${t.removed}` : ''}`;

/**
 * [AGENT-28] [AGENT-25] The token `cinnabar-agent undo --token <name>` means: the one token, live or removed within a
 * day, that has had the name (names compared as core compares them); `added`, its time as `token list` shows it, picks
 * one of several. Several left, or none: why, listing each with when it was added and removed.
 */
export function tokenToUndo(
  settings: AgentSettings,
  name: string,
  o: { added?: string | undefined; now: string },
): TokenEntry | { problem: string } {
  const named = settings.tokens.filter(
    (t) => agentNameKey(t.name) === agentNameKey(name) && stillListed(t, instantMs(o.now), DAY_MS),
  );
  const picked = o.added === undefined ? named : named.filter((t) => t.created === o.added);
  if (picked.length === 1) return picked[0] as TokenEntry;
  if (picked.length > 1)
    return {
      problem: `More than one token has been called “${name.trim()}”: ${picked.map(whenText).join('; ')}. Give --added <time> to pick one.`,
    };
  if (o.added === undefined || !named.length) return noToken(name);
  return {
    problem: `No token called “${name.trim()}” was added at ${o.added}: ${named.map(whenText).join('; ')}.`,
  };
}
