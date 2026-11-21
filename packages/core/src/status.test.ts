import { describe, expect, it } from 'vitest';
import { readStatus, statusIs, statusOf } from './status';

describe('how a stored status reads (ADR 113)', () => {
  it('[DATA-06] done only when it is done; anything else, nothing included, reads as open', () => {
    expect([statusOf('done'), statusOf('open'), statusOf('cancelled'), statusOf(null), statusOf(undefined)]).toEqual([
      'done',
      'open',
      'open',
      'open',
      'open',
    ]);
  });

  it('[DATA-06] the SQL says the same, null-safe, with or without a table alias', () => {
    expect(statusIs('done')).toBe("status IS 'done'");
    expect(statusIs('open', 'c')).toBe("c.status IS NOT 'done'");
    expect(readStatus('t')).toBe("CASE WHEN t.status IS 'done' THEN 'done' ELSE 'open' END");
  });
});
