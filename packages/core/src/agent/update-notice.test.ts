import { describe, expect, it } from 'vitest';
import { AGENT_FEED_PATH, agentFeedAddress, agentFeedTarget, FEED_NAME, feedText, feedVersion } from './update-notice';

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
