import { describe, expect, it } from 'vitest';
import { FEED_NAME, feedText } from './update-notice';

describe('[AGENT-46] the feed a release carries', () => {
  it('[AGENT-46] holds the version alone, under one name', () => {
    expect(JSON.parse(feedText('0.1.0'))).toEqual({ version: '0.1.0' });
    expect(FEED_NAME).toBe('agent-latest.json');
  });
});
