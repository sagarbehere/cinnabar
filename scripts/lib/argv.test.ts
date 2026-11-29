import { describe, expect, it } from 'vitest';
import { arg, positionals } from './argv';

describe('a command line’s option values', () => {
  it('reads the value after a flag; none when the flag is absent; without `needs`, whatever follows', () => {
    expect([arg('--adr', ['--adr', '160']), arg('--adr', []), arg('--adr', ['--adr'])]).toEqual([
      '160',
      undefined,
      undefined,
    ]);
  });

  it('with `needs`, a flag without its value, at the end or before another flag, throws the script’s words', () => {
    const needs = 'Name the relay: --relay wss://<host>';
    expect(arg('--relay', ['--relay', 'wss://x'], { needs })).toBe('wss://x');
    expect(arg('--relay', ['--port', '1'], { needs })).toBeUndefined();
    expect(() => arg('--relay', ['--relay'], { needs })).toThrow(needs);
    expect(() => arg('--relay', ['--relay', '--port', '1'], { needs })).toThrow(needs);
    expect(() => arg('--relay', ['--relay', ''], { needs })).toThrow(needs); // empty: the script's words, not a parse error
    expect(arg('--without-full-run', ['--without-full-run', '-1 day: the VPS is down'], { needs })).toBe(
      '-1 day: the VPS is down',
    ); // a single dash starts a value, as the flags read by hand allowed
  });

  it('leaves the positional arguments once the flags with values and their values are out', () => {
    expect(positionals(['--relay', 'wss://x', 'me@host', '--port', '4100'], ['--relay', '--port'])).toEqual([
      'me@host',
    ]);
  });
});
