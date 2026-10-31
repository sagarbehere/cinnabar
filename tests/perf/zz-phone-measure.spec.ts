// Scratch (not committed): the iPhone check's P3–P5 at 10,000 tasks, in the phone's arrangement.
import type { Page } from '@playwright/test';
import { EMPTY_APP, expect, test } from '../e2e/support/fixtures';
import { largeExport } from '../e2e/support/dataset';
import { importFile } from '../e2e/support/import';
import { queueIdle } from '../e2e/support/queue';
import { screenTitle } from '../e2e/support/landmarks';

test.use({ viewport: { width: 1200, height: 800 } });

type Step = { click: 'back' | 'link' | 'row'; name?: string; ready: 'views' | 'titled' | 'task' };
/** From a click (dispatched in the page) to the first frame where it is ready, and to the queue idle. */
async function timed(page: Page, step: Step) {
  return page.evaluate(async (s) => {
    const h = window as unknown as { __cinnabar: { idle: () => Promise<void> } };
    const aside = () => document.querySelector<HTMLElement>('aside[aria-label=Views]');
    const asideShown = () => { const a = aside(); return !!a && a.getBoundingClientRect().width > 0 && getComputedStyle(a).visibility !== 'hidden'; };
    const buttons = [...document.querySelectorAll<HTMLElement>('button')];
    const el = s.click === 'back' ? buttons.find((b) => b.getAttribute('aria-label') === 'Views' || b.textContent?.trim() === 'Views')
      : s.click === 'link' ? [...(aside()?.querySelectorAll<HTMLElement>('nav button') ?? [])].find((b) => b.textContent?.trim().startsWith(s.name!))
      : document.querySelector<HTMLElement>('[role=treeitem] .title');
    if (!el) throw new Error(`nothing to click for ${JSON.stringify(s)}`);
    const ready = () => s.ready === 'views' ? asideShown() && (aside()?.querySelectorAll('nav button').length ?? 0) > 3
      : s.ready === 'titled' ? document.querySelector('h1')?.textContent?.trim() === s.name && !asideShown() && !!document.querySelector('[role=treeitem]')
      : (() => { const t = document.querySelector('[aria-label="Task details"] [aria-label=Title]'); return !!t && t.getBoundingClientRect().width > 0; })();
    const start = performance.now();
    el.click();
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
    let drawn = -1;
    for (let i = 0; i < 2000; i++) {
      await frame();
      if (ready()) { drawn = performance.now() - start; break; }
    }
    await h.__cinnabar.idle();
    await frame();
    return { drawn: Math.round(drawn), idle: Math.round(performance.now() - start) };
  }, step);
}

test('P3–P5 at 10,000 tasks on the phone', async ({ page, browserName }) => {
  test.setTimeout(600_000);
  const file = await largeExport(10_000);
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  await importFile(page, file);
  await page.keyboard.press('Escape');
  await queueIdle(page);
  if (process.env.THROTTLE && browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) });
  }
  await page.setViewportSize({ width: 393, height: 659 });
  await expect(page.locator('html')).toHaveAttribute('data-arrangement', 'phone');
  const out: Record<string, unknown> = {};
  // the app opens on the list: go to All tasks via the views screen first
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  if (process.env.PROFILE && cdp) {
    await timed(page, { click: 'back', ready: 'views' });
    await timed(page, { click: 'link', name: 'All tasks', ready: 'titled' });
    const count = () => page.evaluate(() => {
      const tree = document.querySelector<HTMLElement>('[role=tree]');
      let sc = tree?.parentElement ?? null;
      while (sc && sc.scrollHeight <= sc.clientHeight) sc = sc.parentElement;
      return { rows: document.querySelectorAll('[role=treeitem]').length, tree: tree ? Math.round(tree.getBoundingClientRect().height) : null, scroller: sc ? [sc.className, sc.clientHeight, getComputedStyle(sc).display] : null };
    });
    console.log('BEFORE', JSON.stringify(await count()));
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    console.log('PROFILED', JSON.stringify(await timed(page, { click: 'back', ready: 'views' })));
    const { profile } = await cdp.send('Profiler.stop');
    console.log('AFTER', JSON.stringify(await count()));
    const self = new Map<string, number>();
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const dt = profile.timeDeltas ?? [];
    (profile.samples ?? []).forEach((id, i) => {
      const n = byId.get(id)!;
      const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
      self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
    });
    console.log('SELF', JSON.stringify([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${Math.round(v)}ms ${k}`), null, 1));
    // inclusive time per function: walk parents
    const parent = new Map<number, number>();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const incl = new Map<string, number>();
    (profile.samples ?? []).forEach((id, i) => {
      const seen = new Set<string>();
      for (let cur: number | undefined = id; cur !== undefined; cur = parent.get(cur)) {
        const n = byId.get(cur)!;
        const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
        if (seen.has(key)) continue;
        seen.add(key);
        incl.set(key, (incl.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
      }
    });
    console.log('INCL', JSON.stringify([...incl].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => `${Math.round(v)}ms ${k}`), null, 1));
    return;
  }
  for (const [name, first] of [['All tasks', true], ['Anytime', true], ['Someday', true], ['All tasks', false], ['Anytime', false]] as const) {
    out[`P3 views from ${(await screenTitle(page).textContent())?.trim()}`] = await timed(page, { click: 'back', ready: 'views' });
    out[`P4 open ${name}${first ? ' (first)' : ''}`] = await timed(page, { click: 'link', name, ready: 'titled' });
  }
  out['P5 open a task (Anytime)'] = await timed(page, { click: 'row', ready: 'task' });
  console.log(`MEASURE ${browserName}${process.env.THROTTLE ? ` ×${process.env.THROTTLE}` : ''}: ${JSON.stringify(out)}`);
});
