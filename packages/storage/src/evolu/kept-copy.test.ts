import { describe, expect, it } from 'vitest';
import { keptCopy, keptValue } from './kept-copy';

type Rows = { id: string; value: string | null; isDeleted: number | null }[];

/** An Evolu holding the kept values' rows: how often they were loaded, and a write that answers the subscription afresh. */
function fakeEvolu(initial: Rows, o: { failFirstLoad?: boolean } = {}) {
  let rows = initial;
  let loads = 0;
  let unsubscribed = 0;
  const subscribers = new Set<() => void>();
  return {
    evolu: {
      loadQuery: async () => {
        loads++;
        if (o.failFirstLoad && loads === 1) throw new Error('refused');
        return rows;
      },
      subscribeQuery: () => (listener: () => void) => {
        subscribers.add(listener);
        return () => {
          if (!subscribers.delete(listener)) throw new Error('unsubscribed twice'); // as Evolu asserts
          unsubscribed++;
        };
      },
      getQueryRows: () => rows,
    } as never,
    /** Another window's write, or this window's: Evolu answers the subscription with the new rows. */
    write: (next: Rows) => {
      rows = next;
      subscribers.forEach((s) => s());
    },
    loads: () => loads,
    subscribers: () => subscribers.size,
    unsubscribed: () => unsubscribed,
  };
}

const row = (id: string, value: string | null, isDeleted: number | null = null) => ({ id, value, isDeleted });
const QUERY = {} as never;

describe('[DATA-13] what the device keeps, held in memory (ADR 230)', () => {
  it('[DATA-13] loaded once, at the first read; every read after it from memory; a deleted row reads as none', async () => {
    const e = fakeEvolu([row('a', '"dark"'), row('b', '1', 1)]);
    const copy = keptCopy(e.evolu, QUERY);
    expect(e.loads()).toBe(0); // nothing read before it is asked
    expect(await copy.get('a')).toBe('"dark"');
    expect(await copy.get('b')).toBeUndefined();
    expect(await copy.get('c')).toBeUndefined();
    expect(e.loads()).toBe(1);
  });

  it('[DATA-13] a write Evolu reports is in the copy before a listener hears it; the same rows again tell no one', async () => {
    const e = fakeEvolu([row('a', '"dark"')]);
    const copy = keptCopy(e.evolu, QUERY);
    const heard: Promise<unknown>[] = []; // each read a change prompted
    copy.onChange(() => void heard.push(copy.get('a')));
    await copy.get('a');
    e.write([row('a', '"light"')]);
    e.write([row('a', '"light"')]);
    await expect.poll(() => heard.length).toBe(1);
    expect(await Promise.all(heard)).toEqual(['"light"']);
    expect(await copy.get('a')).toBe('"light"');
  });

  it('[DATA-13] a load that fails fails its read; the next read loads again', async () => {
    const e = fakeEvolu([row('a', '"dark"')], { failFirstLoad: true });
    const copy = keptCopy(e.evolu, QUERY);
    await expect(copy.get('a')).rejects.toThrow('refused');
    expect(await copy.get('a')).toBe('"dark"');
    expect(e.loads()).toBe(2);
  });

  it('[DATA-13] a load that fails and no read after it: stopping stops nothing twice', async () => {
    const e = fakeEvolu([row('a', '"dark"')], { failFirstLoad: true });
    const copy = keptCopy(e.evolu, QUERY);
    await expect(copy.get('a')).rejects.toThrow('refused');
    expect(() => copy.stop()).not.toThrow();
    expect(e.unsubscribed()).toBe(1);
  });

  it('[DATA-13] a load that fails tells the listener, and a write after it still does, the copy current', async () => {
    const e = fakeEvolu([row('a', '"dark"')], { failFirstLoad: true });
    const copy = keptCopy(e.evolu, QUERY);
    let heard = 0;
    copy.onChange(() => void heard++);
    await expect.poll(() => heard).toBe(1); // the failed load
    e.write([row('a', '"light"')]); // the baseline: Evolu's first rows
    e.write([row('a', '"dusk"')]);
    expect(heard).toBe(2);
    expect(await copy.get('a')).toBe('"dusk"');
  });

  it('[DATA-13] stopped, as the database closes: a read after it subscribes no more', async () => {
    const e = fakeEvolu([row('a', '"dark"')]);
    const copy = keptCopy(e.evolu, QUERY);
    await copy.get('a');
    copy.stop();
    expect(await copy.get('a')).toBe('"dark"'); // from memory
    copy.onChange(() => {});
    expect(() => copy.stop()).not.toThrow();
    expect([e.loads(), e.unsubscribed(), e.subscribers()]).toEqual([1, 1, 0]);
  });

  it('[DATA-13] Evolu answering the subscription before the load: the copy holds it, and the load’s answer tells no one', async () => {
    const e = fakeEvolu([row('a', '"dark"')]);
    const copy = keptCopy(e.evolu, QUERY);
    let heard = 0;
    copy.onChange(() => void heard++);
    e.write([row('a', '"light"')]); // the subscription's answer, as the load is still on its way
    expect(await copy.get('a')).toBe('"light"');
    expect(heard).toBe(0);
  });
});

describe('[DATA-13] a kept value read from its stored text', () => {
  it('[DATA-13] JSON reads as its value; none, or text that isn’t JSON (a damaged row), reads as unset, never throwing', () => {
    expect(keptValue('{"theme":"dark"}')).toEqual({ theme: 'dark' });
    expect(keptValue('false')).toBe(false);
    for (const stored of [undefined, null, '', '{not json', 'dark'])
      expect(keptValue(stored), String(stored)).toBeUndefined();
  });
});
