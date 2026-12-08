// [AGENT-44] [AGENT-31] The Keychain's items through `security`, a fake one here: the real Keychain is never touched.
import { describe, expect, it } from 'vitest';
import { addCommand, keychainOf, KEYCHAIN_SERVICE, type RunSecurity, type SecurityRun } from './keychain';

const FOLDER = '/Users/sam/Library/Application Support/Cinnabar Agent';
const A = { id: 'id-a', name: 'a' };

/**
 * A `security` holding items by (account, generic attribute), reading `-i`'s line as the real one does (checked by hand
 * against a throwaway keychain: double quotes, a backslash or quote escaped); `fail` makes a command fail.
 */
function fakeSecurity(o: { fail?: string; keeps?: (secret: string) => string } = {}) {
  const items = new Map<string, string>();
  const runs: { argv: readonly string[]; input: string | undefined }[] = [];
  const labels: string[] = [];
  const done = (status: number, stdout = '', stderr = ''): SecurityRun => ({ status, stdout, stderr });
  const flag = (argv: readonly string[], f: string) => {
    const at = argv.indexOf(f);
    return at < 0 ? undefined : argv[at + 1];
  };
  const run: RunSecurity = (argv, input) => {
    runs.push({ argv, input });
    if (o.fail && (argv[0] === o.fail || (argv[0] === '-i' && o.fail === 'add')))
      return done(45, '', 'security: it failed.');
    if (argv[0] === '-i') {
      const words = [...(input ?? '').matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].map((m) =>
        m[1] === undefined ? m[2]! : m[1].replace(/\\(.)/g, '$1'),
      );
      expect(flag(words, '-s')).toBe(KEYCHAIN_SERVICE);
      // the Keychain keys an item by its service and account alone: a second add of one account replaces it, -U or not
      for (const k of [...items.keys()]) if (k.startsWith(`${flag(words, '-a')}|`)) items.delete(k);
      items.set(`${flag(words, '-a')}|${flag(words, '-G')}`, (o.keeps ?? ((s) => s))(flag(words, '-w')!));
      labels.push(flag(words, '-l')!);
      return done(0);
    }
    const matches = [...items.keys()].filter((k) => {
      const [account, folder] = k.split('|');
      const a = flag(argv, '-a');
      // as the real one, tried on a throwaway keychain: given an account, -G is ignored; without one, it filters
      return a === undefined ? folder === flag(argv, '-G') : a === account;
    });
    if (!matches.length) return done(44, '', 'security: The specified item could not be found in the keychain.');
    if (argv[0] === 'find-generic-password') return done(0, `${items.get(matches[0]!)}\n`);
    items.delete(matches[0]!); // delete-generic-password: the first match
    return done(0);
  };
  return { run, runs, items, labels };
}

describe('[AGENT-44] the Keychain’s items', () => {
  it('[AGENT-44] the add is one line of security’s input: the id its account, the name in its label, quoted', () => {
    expect(addCommand(FOLDER, { id: 'id-1', name: 'my "odd" name\\x' }, 'cin_abc')).toBe(
      `add-generic-password -U -s "Cinnabar Agent" -a "id-1" -l "Cinnabar Agent: my \\"odd\\" name\\\\x" -G "${FOLDER}" -w "cin_abc"\n`,
    );
    // a line break in a name would end the command: the label keeps it on one line
    expect(addCommand(FOLDER, { id: 'id-2', name: 'two\nlines' }, 'cin_x')).toContain('-l "Cinnabar Agent: two lines"');
  });

  it('[AGENT-44] store puts the secret on security’s input, never in its arguments, and reads it back', () => {
    const security = fakeSecurity();
    const keychain = keychainOf(FOLDER, security.run);
    keychain.store({ id: 'id-1', name: 'Claude' }, 'cin_secret');
    expect(security.runs.every((r) => !r.argv.join(' ').includes('cin_secret'))).toBe(true);
    expect(security.runs[0]!.argv).toEqual(['-i']);
    expect(keychain.read('id-1')).toBe('cin_secret');
    expect(keychain.read('nobody')).toBeNull();
    // two installations' tokens of one name are two items: the Keychain keys by account, here the token's id
    keychainOf('/another/installation', security.run).store({ id: 'id-2', name: 'Claude' }, 'cin_other');
    expect(keychain.read('id-1')).toBe('cin_secret');
    expect(security.labels).toEqual(['Cinnabar Agent: Claude', 'Cinnabar Agent: Claude']); // Keychain Access shows the name
  });

  it('[AGENT-44] a store that fails, or a secret read back other than given, is an error', () => {
    expect(() => keychainOf(FOLDER, fakeSecurity({ fail: 'add' }).run).store(A, 'cin_x')).toThrow(
      'The Keychain couldn’t keep the token’s secret (security’s exit 45): security: it failed.',
    );
    expect(() => keychainOf(FOLDER, fakeSecurity({ keeps: (s) => s.slice(1) }).run).store(A, 'cin_x')).toThrow(
      'The Keychain didn’t keep the token’s secret as given.',
    );
  });

  it('[AGENT-44] [AGENT-33] remove deletes one token’s; removeAll every one of the installation, and only its', () => {
    const security = fakeSecurity();
    const keychain = keychainOf(FOLDER, security.run);
    const other = keychainOf('/another/installation', security.run);
    for (const id of ['a', 'b', 'c']) keychain.store({ id, name: id }, `cin_${id}`);
    other.store({ id: 'd', name: 'a' }, 'cin_other');
    keychain.remove('a');
    keychain.remove('a'); // gone already: nothing to do
    expect(keychain.read('a')).toBeNull();
    keychain.removeAll();
    expect([...security.items.keys()]).toEqual(['d|/another/installation']);
  });

  it('[AGENT-44] a read or delete that fails otherwise than finding nothing is an error', () => {
    expect(() => keychainOf(FOLDER, fakeSecurity({ fail: 'find-generic-password' }).run).read('a')).toThrow(
      'The Keychain couldn’t read the token’s secret (security’s exit 45)',
    );
    expect(() => keychainOf(FOLDER, fakeSecurity({ fail: 'delete-generic-password' }).run).removeAll()).toThrow(
      'The Keychain couldn’t delete a token’s secret (security’s exit 45)',
    );
  });
});
