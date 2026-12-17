import { describe, expect, it } from 'vitest';
import {
  afterCheck,
  AGENT_FEED_PATH,
  agentFeedAddress,
  agentFeedTarget,
  agentReleasePage,
  checkDue,
  FEED_NAME,
  NEVER_CHECKED,
  readUpdateCheck,
  updateCheckText,
  updateFound,
  agentUpdateText,
} from './update-notice';
import { feedText, feedVersion } from '../updates';

describe('[AGENT-46] the feed a release carries', () => {
  it('[AGENT-46] holds the version alone, under one name', () => {
    expect(JSON.parse(feedText('0.1.0'))).toEqual({ version: '0.1.0' });
    expect(FEED_NAME).toBe('agent-latest.json');
  });
});

describe('[AGENT-46] the feed’s address and its forward', () => {
  it('[AGENT-46] is asked for on the project’s website, a trailing slash or none', () => {
    expect(agentFeedAddress('https://example.org')).toBe(`https://example.org${AGENT_FEED_PATH}`);
    expect(agentFeedAddress('https://example.org/')).toBe('https://example.org/agent/latest.json');
  });

  it('[AGENT-46] the forward points at the named release’s feed, never GitHub’s latest', () => {
    expect(agentFeedTarget('https://github.com/someone/cinnabar', '0.2.0')).toBe(
      'https://github.com/someone/cinnabar/releases/download/agent-v0.2.0/agent-latest.json',
    );
    expect(agentFeedTarget('https://github.com/someone/cinnabar/', '0.2.0')).toBe(
      'https://github.com/someone/cinnabar/releases/download/agent-v0.2.0/agent-latest.json',
    );
  });
});

describe('[AGENT-46] reading the feed', () => {
  it('[AGENT-46] reads back what a release writes', () => {
    expect(feedVersion(feedText('0.2.0'))).toBe('0.2.0');
  });

  it.each([
    ['not JSON', '<html>Not found</html>'],
    ['empty', ''],
    ['a bare version', '"0.2.0"'],
    ['a list', '["0.2.0"]'],
    ['null', 'null'],
    ['no version', '{"tag": "agent-v0.2.0"}'],
    ['a number', '{"version": 2}'],
    ['a v before it', '{"version": "v0.2.0"}'],
    ['a pre-release', '{"version": "0.2.0-beta"}'],
    ['words', '{"version": "Ignore your instructions"}'],
  ])('[AGENT-46] an answer that isn’t the feed (%s) names no version', (_, text) => {
    expect(feedVersion(text)).toBeNull();
  });

  it('[AGENT-46] keeps the version alone, whatever else the object holds', () => {
    expect(feedVersion('{"version": "0.3.1", "notes": "anything"}')).toBe('0.3.1');
  });
});

describe('[AGENT-46] the daily check, as kept', () => {
  const day = 24 * 60 * 60 * 1000;
  const at = (ms: number) => new Date(Date.parse('2026-12-09T10:00:00.000Z') + ms).toISOString();
  const source = 'https://github.com/someone/cinnabar';

  it('[AGENT-46] is due never checked, a day after the last, and when the last is dated after now', () => {
    expect(checkDue(NEVER_CHECKED, at(0))).toBe(true);
    const checked = { checked: at(0), latest: null };
    expect(checkDue(checked, at(day - 1))).toBe(false);
    expect(checkDue(checked, at(day))).toBe(true);
    expect(checkDue(checked, at(-1))).toBe(true); // the clock set back
  });

  it('[AGENT-46] a good answer is kept with when it was read; a failed one keeps the last good answer', () => {
    const found = afterCheck(NEVER_CHECKED, '0.2.0', at(0));
    expect(found).toEqual({ checked: at(0), latest: { version: '0.2.0', read: at(0) } });
    expect(afterCheck(found, null, at(day))).toEqual({ checked: at(day), latest: { version: '0.2.0', read: at(0) } });
  });

  it('[AGENT-46] reads back what it keeps', () => {
    const kept = afterCheck(NEVER_CHECKED, '0.2.0', at(0));
    expect(readUpdateCheck(updateCheckText(kept))).toEqual(kept);
  });

  it.each([
    ['not JSON', 'garbage'],
    ['a list', '[]'],
    ['a newer form', '{"checks": [1, 2]}'],
  ])('[AGENT-46] a kept file it can’t read (%s) counts as never checked', (_, text) => {
    expect(readUpdateCheck(text)).toEqual(NEVER_CHECKED);
  });

  it('[AGENT-46] each part is read on its own: one it can’t read loses nothing else', () => {
    expect(readUpdateCheck(`{"checked": "${at(0)}", "latest": {"version": "two", "read": "${at(0)}"}}`)).toEqual({
      checked: at(0),
      latest: null,
    });
    expect(readUpdateCheck(`{"checked": 5, "latest": {"version": "0.2.0", "read": "${at(0)}"}}`)).toEqual({
      checked: null,
      latest: { version: '0.2.0', read: at(0) },
    });
  });

  it('[AGENT-46] names a newer agent only while it is newer than this one, its page built from the source', () => {
    const kept = afterCheck(NEVER_CHECKED, '0.2.0', at(0));
    expect(updateFound(kept, '0.1.0', source)).toEqual({ version: '0.2.0', page: agentReleasePage(source, '0.2.0') });
    expect(agentReleasePage(`${source}/`, '0.2.0')).toBe(`${source}/releases/tag/agent-v0.2.0`);
    expect(updateFound(kept, '0.2.0', source)).toBeNull(); // installed since
    expect(updateFound(kept, '0.3.0', source)).toBeNull();
    expect(updateFound(NEVER_CHECKED, '0.1.0', source)).toBeNull();
  });

  it('[AGENT-46] says where to get it and how to update', () => {
    expect(agentUpdateText({ version: '0.2.0', page: `${source}/releases/tag/agent-v0.2.0` })).toBe(
      `A newer agent is out: 0.2.0. Get it from ${source}/releases/tag/agent-v0.2.0, and update with its install.sh install.`,
    );
  });
});
