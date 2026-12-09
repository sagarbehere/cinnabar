import { fixedClock } from '@cinnabar/core/testing';
import { AGENT_VERSION } from '@cinnabar/core/app-info';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { askFeed, FEED_MAX_BYTES, FEED_MAX_FORWARDS, startUpdateChecks, type FeedFetch } from './update-check';

const FEED = 'https://example.org/agent/latest.json';
const RELEASE = 'https://github.com/someone/cinnabar/releases/download/agent-v99.0.0/agent-latest.json';
const links = { source: 'https://github.com/someone/cinnabar', website: 'https://example.org', support: null };

/** A web that answers each address from `pages`: a forward (`→ <address>`), or a body with its status. */
function web(pages: Record<string, string | { status: number; body: string }>) {
  const asked: { address: string; init: RequestInit }[] = [];
  const fetch: FeedFetch = (address, init) => {
    asked.push({ address, init });
    const page = pages[address];
    if (page === undefined) return Promise.reject(new TypeError('fetch failed'));
    if (typeof page === 'string' && page.startsWith('→ '))
      return Promise.resolve(new Response(null, { status: 302, headers: { location: page.slice(2) } }));
    const { status, body } = typeof page === 'string' ? { status: 200, body: page } : page;
    return Promise.resolve(new Response(body, { status }));
  };
  return { fetch, asked };
}

describe('[AGENT-46] asking for the feed', () => {
  it('[AGENT-46] follows the website’s forward to the release’s feed, sending only its User-Agent', async () => {
    const { fetch, asked } = web({ [FEED]: `→ ${RELEASE}`, [RELEASE]: '{"version":"99.0.0"}\n' });
    expect(await askFeed(FEED, { fetch, version: '0.1.0' })).toEqual({ version: '99.0.0' });
    expect(asked.map((a) => a.address)).toEqual([FEED, RELEASE]);
    for (const { init } of asked) {
      expect(init.headers).toEqual({ 'user-agent': 'cinnabar-agent/0.1.0' });
      expect(init).toMatchObject({ redirect: 'manual', credentials: 'omit' });
      expect(init.body).toBeUndefined();
    }
  });

  it('[AGENT-46] follows a forward given relative to the address', async () => {
    const { fetch } = web({ [FEED]: '→ /elsewhere.json', 'https://example.org/elsewhere.json': '{"version":"1.2.3"}' });
    expect(await askFeed(FEED, { fetch, version: '0.1.0' })).toEqual({ version: '1.2.3' });
  });

  it('[AGENT-46] refuses a forward that isn’t https, and asks nothing there', async () => {
    const plain = 'http://example.org/agent/latest.json';
    const { fetch, asked } = web({ [FEED]: `→ ${plain}`, [plain]: '{"version":"99.0.0"}' });
    expect(await askFeed(FEED, { fetch, version: '0.1.0' })).toEqual({ failed: 'a forward that isn’t https' });
    expect(asked.map((a) => a.address)).toEqual([FEED]);
  });

  it('[AGENT-46] stops after its most forwards', async () => {
    const pages = Object.fromEntries(
      Array.from({ length: FEED_MAX_FORWARDS + 2 }, (_, i) => [
        i === 0 ? FEED : `https://example.org/${i}`,
        `→ https://example.org/${i + 1}`,
      ]),
    );
    expect(await askFeed(FEED, { fetch: web(pages).fetch, version: '0.1.0' })).toEqual({ failed: 'too many forwards' });
  });

  it.each([
    [{ status: 404, body: 'Not Found' }, 'an answer that isn’t 200'],
    ['<!doctype html><p>Not the feed', 'an answer that isn’t the feed'],
    [`{"version":"99.0.0","pad":"${'x'.repeat(FEED_MAX_BYTES)}"}`, 'an answer longer than 4 KB'],
  ])('[AGENT-46] an answer that isn’t the feed fails, in words that hold nothing of it (%#)', async (page, failed) => {
    expect(await askFeed(FEED, { fetch: web({ [FEED]: page }).fetch, version: '0.1.0' })).toEqual({ failed });
  });

  it('[AGENT-46] no answer fails with the request’s error, for the log by its kind', async () => {
    const answer = await askFeed(FEED, { fetch: web({}).fetch, version: '0.1.0' });
    expect(answer).toMatchObject({ failed: 'no answer' });
    expect('error' in answer && answer.error).toBeInstanceOf(TypeError);
  });

  it('[AGENT-46] a forward it can’t read fails as a check, never as a fault', async () => {
    const { fetch } = web({ [FEED]: '→ https://exa mple.org:99999/x' });
    expect(await askFeed(FEED, { fetch, version: '0.1.0' })).toEqual({ failed: 'a forward it can’t read' });
  });

  it('[AGENT-46] a connection that drops while a forward’s body is let go fails as a check, never as a fault', async () => {
    const dropped = new ReadableStream({
      cancel: () => Promise.reject(new TypeError('terminated')),
    });
    const fetch: FeedFetch = () =>
      Promise.resolve(new Response(dropped, { status: 302, headers: { location: RELEASE } }));
    expect(await askFeed(FEED, { fetch, version: '0.1.0' })).toMatchObject({ failed: 'no answer' });
  });

  it('[AGENT-46] gives up after its time limit', async () => {
    const fetch: FeedFetch = (_, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
    expect(await askFeed(FEED, { fetch, version: '0.1.0', timeoutMs: 10 })).toMatchObject({ failed: 'no answer' });
  });
});

describe('[AGENT-46] the service’s daily check', () => {
  const day = 24 * 60 * 60 * 1000;
  let now = Date.parse('2026-12-09T10:00:00.000Z');
  const clock = { ...fixedClock(), now: () => new Date(now).toISOString() };

  /** The checks over a fresh folder, a web, and a log that keeps its lines. */
  function checks(o: { pages: Parameters<typeof web>[0]; on?: () => boolean; links?: typeof links | null }) {
    const dir = tempDir('agent-updates');
    onTestFinished(() => dir[Symbol.dispose]());
    mkdirSync(join(dir.path, 'agent'), { mode: 0o700 });
    const path = join(dir.path, 'agent', 'update-check.json');
    const w = web(o.pages);
    const warned: { message: string; data?: unknown }[] = [];
    const started = startUpdateChecks({
      path,
      links: o.links === undefined ? links : o.links,
      on: o.on ?? (() => true),
      clock,
      log: { warn: (message, data) => void warned.push({ message, data }) },
      fetch: w.fetch,
      everyMs: 60 * 60 * 1000,
    });
    onTestFinished(() => started.stop());
    return { ...started, path, asked: w.asked, warned };
  }

  it('[AGENT-46] asks at the start, keeps a newer version, and offers it with its page', async () => {
    const c = checks({ pages: { [FEED]: `→ ${RELEASE}`, [RELEASE]: '{"version":"99.0.0"}' } });
    await c.stop();
    expect(c.asked).toHaveLength(2);
    expect(c.current()).toEqual({
      version: '99.0.0',
      page: 'https://github.com/someone/cinnabar/releases/tag/agent-v99.0.0',
    });
  });

  it('[AGENT-46] asks at most once a day: a start within the day asks nothing', async () => {
    const pages = { [FEED]: `{"version":"${AGENT_VERSION}"}` };
    const first = checks({ pages });
    await first.stop();
    expect(first.asked).toHaveLength(1);
    expect(first.current()).toBeNull(); // this version: none newer
    const kept = readFileSync(first.path, 'utf8');
    now += day - 1;
    const again = startUpdateChecks({
      path: first.path,
      links,
      on: () => true,
      clock,
      log: { warn: () => {} },
      fetch: web(pages).fetch,
    });
    await again.stop();
    expect(readFileSync(first.path, 'utf8')).toBe(kept);
    now += 1;
  });

  it('[AGENT-46] a failed check logs one line without the answer, and keeps the last good answer', async () => {
    const c = checks({ pages: { [FEED]: '{"version":"99.0.0"}' } });
    await c.stop();
    now += day;
    const later = startUpdateChecks({
      path: c.path,
      links,
      on: () => true,
      clock,
      log: { warn: (message, data) => void c.warned.push({ message, data }) },
      fetch: web({ [FEED]: '<html>secret words</html>' }).fetch,
    });
    await later.stop();
    expect(c.warned).toEqual([
      { message: 'The check for a newer agent failed.', data: { reason: 'an answer that isn’t the feed' } },
    ]);
    expect(JSON.stringify(c.warned)).not.toContain('secret');
    expect(later.current()?.version).toBe('99.0.0');
  });

  it('[AGENT-46] a failed check counts as the day’s ask: a start later that day asks nothing', async () => {
    const c = checks({ pages: { [FEED]: '→ https://exa mple.org:99999/x' } });
    await c.stop();
    expect(c.asked).toHaveLength(1);
    const again = startUpdateChecks({
      path: c.path,
      links,
      on: () => true,
      clock,
      log: { warn: () => {} },
      fetch: web({ [FEED]: '{"version":"99.0.0"}' }).fetch,
    });
    await again.stop();
    expect(again.current()).toBeNull(); // not asked again
  });

  it('[AGENT-46] asks nothing when it can’t keep the time of asking', async () => {
    const w = web({ [FEED]: '{"version":"99.0.0"}' });
    const warned: string[] = [];
    const c = startUpdateChecks({
      path: '/nonexistent-folder-of-the-test/update-check.json',
      links,
      on: () => true,
      clock,
      log: { warn: (message) => void warned.push(message) },
      fetch: w.fetch,
    });
    await c.stop();
    expect(w.asked).toEqual([]);
    expect(warned).toEqual(['The check for a newer agent couldn’t be kept.']);
  });

  it('[AGENT-46] off, it asks nothing and offers nothing', async () => {
    const c = checks({ pages: { [FEED]: '{"version":"99.0.0"}' }, on: () => false });
    await c.stop();
    expect(c.asked).toEqual([]);
    expect(existsSync(c.path)).toBe(false);
    writeFileSync(c.path, JSON.stringify({ checked: clock.now(), latest: { version: '99.0.0', read: clock.now() } }));
    expect(c.current()).toBeNull();
  });

  it('[AGENT-46] a build that names no website asks nothing', async () => {
    const c = checks({ pages: { [FEED]: '{"version":"99.0.0"}' }, links: null });
    await c.stop();
    expect(c.asked).toEqual([]);
    expect(c.current()).toBeNull();
  });
});
