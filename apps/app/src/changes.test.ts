import { describe, expect, it } from 'vitest';
import { trackChanges } from './changes';

/** A tracker whose posted jobs wait in a list, run by `drain` in order, as the serial queue would run them. */
function setup() {
  const log: string[] = [];
  const queued: (() => unknown)[] = [];
  const t = trackChanges({
    unasked: (_cause, job) => job(),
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
      unasked: (_cause, job) => job(),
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

describe('whether the last refresh is current (R-112)', () => {
  it('false from a change until the refresh that started after it has finished; a failed refresh leaves it false', async () => {
    let finish!: () => void;
    let fail = false;
    const t = trackChanges({
      unasked: (_cause, job) => job(),
      post: () => undefined,
      refresh: () => (fail ? Promise.reject(new Error('down')) : new Promise<void>((done) => void (finish = done))),
      maintenance: async () => undefined,
    });
    expect(t.upToDate()).toBe(true);
    t.changed();
    expect(t.upToDate()).toBe(false);
    const running = t.catchUp();
    expect(t.upToDate()).toBe(false); // started, not finished: the copy still predates the change
    finish();
    await running;
    expect(t.upToDate()).toBe(true);
    t.changed();
    fail = true;
    await expect(t.catchUp()).rejects.toThrow('down');
    expect(t.upToDate()).toBe(false);
  });
});
