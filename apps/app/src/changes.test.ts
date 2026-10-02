import { describe, expect, it } from 'vitest';
import { trackChanges } from './changes';

/** A tracker whose posted jobs wait in a list, run by `drain` in order, as the serial queue would run them. */
function setup() {
  const log: string[] = [];
  const queued: (() => Promise<void>)[] = [];
  const t = trackChanges({
    post: (job) => void queued.push(job),
    refresh: async () => void log.push('refresh'),
    maintenance: async () => void log.push('maintenance'),
  });
  const drain = async () => {
    while (queued.length) await queued.shift()!();
  };
  return { t, log, queued, drain };
}

describe('when the list refreshes (ADR 057)', () => {
  it('[SYNC-03] a command’s own write: its job refreshes once at its end; the posted job only repairs', async () => {
    const { t, log, drain } = setup();
    t.changed(); // signalled before mutate resolved
    await t.catchUp(); // the end of the command's job
    await drain();
    expect(log).toEqual(['refresh', 'maintenance']);
  });

  it('[SYNC-03] a burst of synced changes: one job, one repair check, one refresh', async () => {
    const { t, log, queued, drain } = setup();
    t.changed();
    t.changed();
    t.changed();
    expect(queued).toHaveLength(1);
    await drain();
    expect(log).toEqual(['maintenance', 'refresh']);
  });

  it('[SYNC-03] nothing changed: catching up does nothing', async () => {
    const { t, log } = setup();
    await t.catchUp();
    expect(log).toEqual([]);
  });

  it('[SYNC-03] a refresh that fails leaves the change to show: the next catch-up tries again', async () => {
    let fail = true;
    const log: string[] = [];
    const t = trackChanges({
      post: () => {},
      refresh: async () => {
        log.push('refresh');
        if (fail) throw new Error('database busy');
      },
      maintenance: async () => {},
    });
    t.changed();
    await expect(t.catchUp()).rejects.toThrow('database busy');
    fail = false;
    await t.catchUp();
    await t.catchUp(); // caught up now: nothing more
    expect(log).toEqual(['refresh', 'refresh']);
  });

  it('[SYNC-03] a change after the job started is caught up by the next job', async () => {
    const { t, log, queued, drain } = setup();
    t.changed();
    const first = queued.shift()!;
    const running = first();
    t.changed(); // arrives while the first job runs (e.g. maintenance repaired something)
    await running;
    await drain();
    expect(log).toEqual(['maintenance', 'refresh', 'maintenance']);
  });
});
