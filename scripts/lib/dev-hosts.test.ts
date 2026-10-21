import { describe, expect, it } from 'vitest';
import { devHosts } from './dev-hosts';

describe('the development server’s hosts (R-189)', () => {
  it('none by default; a comma-separated list, trimmed, empty entries dropped', () => {
    expect(devHosts({})).toEqual([]);
    expect(devHosts({ CINNABAR_DEV_HOSTS: '' })).toEqual([]);
    expect(devHosts({ CINNABAR_DEV_HOSTS: ' .example.net, dev.local ,,' })).toEqual(['.example.net', 'dev.local']);
  });
});
