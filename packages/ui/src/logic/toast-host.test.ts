import { describe, expect, it } from 'vitest';
import { toastHosts } from './toast-host';

describe('[UI-88] D76: the modal that hosts the toasts', () => {
  it('none at first: the page’s bottom; a modal that claims them has them, the innermost of two, and each going hands them back', () => {
    const hosts = toastHosts<string>();
    expect(hosts.host.value).toBeNull();
    hosts.claim('quick-add sheet');
    expect(hosts.host.value).toBe('quick-add sheet');
    hosts.claim('picker'); // opened over it
    expect(hosts.host.value).toBe('picker');
    hosts.release('picker');
    expect(hosts.host.value).toBe('quick-add sheet');
    hosts.release('quick-add sheet');
    expect(hosts.host.value).toBeNull();
  });

  it('a claim again moves that modal innermost; releasing one that never claimed changes nothing', () => {
    const hosts = toastHosts<string>();
    hosts.claim('a');
    hosts.claim('b');
    hosts.claim('a');
    expect(hosts.host.value).toBe('a');
    hosts.release('c');
    hosts.release('a');
    expect(hosts.host.value).toBe('b');
  });
});
