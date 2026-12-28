// [UI-113] ADR 232 decision 7: no user text in the diagnostic log. An account whose every text field holds a marker
// (the recovery phrase and the relay's address too), driven through the store's paths that write a line: every command
// as a slow job with *Detailed timing* on (its busy line and its stages), the reminders' plan, a failure's line, and
// the copy with its header. The wakes' outcomes and the trace are driven in their own tests with the same marker
// (`wakes.test.ts`, `resume-probe.test.ts`).
import { createDefaultRegistry, type CommandId } from '@cinnabar/core';
import type { CollectedTrace } from '@cinnabar/storage/adapter';
import { describe, expect, it, vi } from 'vitest';
import { memoryWakes } from '../dev-wakes';
import { slowJobLogger } from './wakes';
import { createTestStore, LOG_MARKER, MARKED, markedLines, testAccount } from './testing';

/** Every stage's measure, as the trace collects it, each request and lock named as storage names them. */
const STAGES: CollectedTrace = {
  missing: [],
  between: () => ({
    requests: [{ kind: 'Query', queuedAt: 0, sentAt: 1, answeredAt: 900, ran: null }],
    deliveries: [{ message: 'Query', to: 'coordinator', postedAt: 0, receivedAt: 500 }],
    gaps: [{ in: 'page', at: 10, ms: 600 }],
    locks: [{ name: 'cinnabar:local-state', in: 'page', requestedAt: 0, grantedAt: 700 }],
  }),
};

/** Commands that leave the page or end the account; the rest run on the marked account. */
const NOT_RUN = new Set<CommandId>(['app.reload' as CommandId]);

describe('no user text in the diagnostic log (ADR 232 decision 7)', () => {
  it('[UI-113] every command’s job written as slow, with Detailed timing’s stages, the plan’s line and the copy’s header hold no marker', async () => {
    let now = Date.parse('2026-09-27T09:00:00Z');
    const wakes = memoryWakes(() => now);
    const logger = slowJobLogger(wakes, {
      eventsSince: () => [{ at: 0, name: 'transportOpen' }],
      collect: async () => STAGES,
      detailed: () => true,
    })!;
    const account = { ...testAccount({ relay: MARKED.relay }), phrase: MARKED.phrase };
    const { store, core } = await createTestStore({
      wakes,
      log: wakes,
      account,
      device: MARKED.device,
      jobCosts: { ended: (job) => logger.ended({ ...job, slow: true }) }, // every job as one that showed "Working…"
    });
    await store.run('settings.detailedTimingOn');
    await store.run('property.create', {
      key: 'zqx',
      name: MARKED.property,
      type: 'select',
      options: [{ label: MARKED.option }],
    });
    await store.run('view.save', { view: { name: MARKED.view, filter: { all: [] } } });
    await core.task({ title: MARKED.title, notes: MARKED.notes, inbox: true, tags: [MARKED.tag] });
    await store.testing.idle();

    const ids = createDefaultRegistry()
      .all()
      .map((c) => c.id)
      .filter((id) => !NOT_RUN.has(id));
    // each command by its id alone, its arguments left out: the registry checks what it needs
    const runAny = store.run as (id: CommandId) => Promise<unknown>;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined); // each refusal's raw error, the console's
    for (const id of ids) {
      const first = store.state.outline[0]?.id;
      if (first) store.testing.select(first, 'replace');
      await runAny(id).catch(() => undefined); // one that needs what isn't there fails; its job is still written
      await store.testing.idle();
      now += 1_000;
    }
    quiet.mockRestore();
    await store.run('settings.detailedTimingOn'); // the commands turned it off again on their way
    await store.openHelp('diagnostics');
    store.copyWakeLog();
    await store.testing.idle();

    const log = await wakes.read();
    const copied = account.calls.filter((c) => c.startsWith('copy ')).join('\n');
    expect(log.split('\n').length).toBeGreaterThan(ids.length); // a line for each command's job, and its stages
    expect(copied).toContain('Detailed timing on'); // the copy and its header were made
    expect([markedLines(log), markedLines(copied)]).toEqual([[], []]);
    expect(LOG_MARKER).toBe(MARKED.title.split(' ')[0]); // the marker is what every field holds
  });
});
