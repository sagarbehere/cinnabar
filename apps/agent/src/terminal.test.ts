// [AGENT-31] A command's output whose reader closes, and any other failure to write.
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { endWhenReaderCloses, READER_CLOSED_EXIT } from './terminal';

/** A stream whose write fails with `code`, as Node emits it. */
function failing(code: string) {
  const stream = new EventEmitter();
  const exits: number[] = [];
  endWhenReaderCloses(stream as unknown as NodeJS.WriteStream, (c) => exits.push(c));
  const fail = () => stream.emit('error', Object.assign(new Error(`write ${code}`), { code }));
  return { exits, fail };
}

describe('[AGENT-31] a reader that closes early', () => {
  it('[AGENT-31] a closed reader (EPIPE) ends the command with a broken pipe’s code, never a success', () => {
    const { exits, fail } = failing('EPIPE');
    fail();
    expect(exits).toEqual([READER_CLOSED_EXIT]);
    expect(READER_CLOSED_EXIT).not.toBe(0);
  });

  it('[AGENT-31] any other failure to write is thrown, ending nothing quietly', () => {
    const { exits, fail } = failing('ENOSPC');
    expect(fail).toThrow('write ENOSPC');
    expect(exits).toEqual([]);
  });
});
