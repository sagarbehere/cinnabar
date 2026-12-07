import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import {
  agentLabel,
  agentNameProblem,
  agentName,
  followDeviceLabel,
  deviceLabel,
  isIos,
  isIosSafari,
  keyPlatform,
  labelProblem,
  platformName,
  renameDevice,
  type PlatformName,
} from './device';
import { readTask, testCore } from './testing';

/** A LocalState held in memory, as the app's is on one device. */
const memory = () => createMemoryLocalState();

const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  ipadOld: 'Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

describe('the device label ([DATA-09], ADR 091)', () => {
  it('[DATA-09] until named, a device is called by its platform; an iPad asking for the desktop site by its touch screen', () => {
    expect(platformName(UA.mac, 0)).toBe('Mac');
    expect(platformName(UA.mac, 5)).toBe('iPad');
    expect(platformName(UA.ipadOld, 5)).toBe('iPad');
    expect(platformName(UA.iphone, 5)).toBe('iPhone');
    expect(platformName(UA.windows, 0)).toBe('Windows');
    expect(platformName(UA.linux, 0)).toBe('Linux');
    expect(platformName(UA.android, 5)).toBe('Android'); // ADR 095: its user agent says Linux too
    expect(platformName('', 0)).toBe('Browser');
  });

  it('[CMD-07] Apple’s keys on a Mac, an iPhone and an iPad (one in desktop mode too); Ctrl’s everywhere else (R-138)', () => {
    const names: PlatformName[] = ['Mac', 'iPhone', 'iPad', 'Windows', 'Android', 'Linux', 'Browser'];
    expect(names.filter(isIos)).toEqual(['iPhone', 'iPad']); // [UI-40] an iPhone or an iPad, whatever the browser
    expect(names.map((n) => [n, keyPlatform(n)])).toEqual([
      ['Mac', 'mac'],
      ['iPhone', 'mac'],
      ['iPad', 'mac'],
      ['Windows', 'other'],
      ['Android', 'other'],
      ['Linux', 'other'],
      ['Browser', 'other'],
    ]);
    expect(keyPlatform(platformName(UA.mac, 5))).toBe('mac'); // an iPad that asks for the desktop site
  });

  it('[UI-40] Safari itself on an iPhone or iPad, an iPad asking for the desktop site too; not another iOS browser or a Mac (ADR 168, R-214)', () => {
    const chrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';
    const firefox =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15';
    const edge =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/130.0 Mobile/15E148 Safari/605.1.15';
    const safari = (ua: string, touch: number) => isIosSafari(platformName(ua, touch), ua);
    expect([safari(UA.iphone, 5), safari(UA.mac, 5), safari(UA.ipadOld, 5)]).toEqual([true, true, true]); // the Mac's UA with touch: an iPad's desktop site
    expect([safari(chrome, 5), safari(firefox, 5), safari(edge, 5), safari(UA.mac, 0), safari(UA.android, 5)]).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('[DATA-09] a label is trimmed, 1–40 characters, never repair and never starting with agent:, in any case', () => {
    expect(labelProblem('Studio Mac')).toBeNull();
    expect(labelProblem('  Studio Mac  ')).toBeNull();
    expect(labelProblem('x'.repeat(40))).toBeNull();
    expect(labelProblem('🍎'.repeat(40))).toBeNull(); // characters, not UTF-16 units
    expect(labelProblem('x'.repeat(41))).toBe('A device’s name has at most 40 characters.');
    expect(labelProblem('   ')).toBe('This device needs a name.');
    expect(labelProblem('')).toBe('This device needs a name.');
    for (const reserved of ['repair', 'Repair', ' REPAIR '])
      expect(labelProblem(reserved)).toBe(`“${reserved.trim()}” is kept for the app’s own changes.`);
    for (const agent of ['agent:Hermes', ' AGENT:x ', 'Agent:', 'agent:'])
      expect(labelProblem(agent), agent).toBe('Names starting with “agent:” are kept for AI agents.');
    for (const free of ['Hermes', 'hermes', 'agents', 'agent', 'my agent:x', 'repairs'])
      expect(labelProblem(free), free).toBeNull();
  });

  it('[AGENT-06] an agent signs as agent:<name>; its name is read back from that exact prefix alone', () => {
    expect(agentLabel('Hermes')).toBe('agent:Hermes');
    expect(agentName(agentLabel('Claude (Mac)'))).toBe('Claude (Mac)');
    expect(agentName('agent: Hermes')).toBe('Hermes');
    expect(agentName('agent:')).toBe('');
    for (const device of ['Mac', 'AGENT:x', 'my agent:x', 'repair']) expect(agentName(device), device).toBeNull();
  });

  it('[DATA-09] reading the label falls back to the platform and writes nothing', async () => {
    const local = memory();
    expect(await deviceLabel(local, 'Mac')).toBe('Mac');
    expect(await local.get('device_label')).toBeUndefined();
  });

  it('[CMD-48] [DATA-09] a rename is kept on the device and signs the writes made from then on, never a stored row', async () => {
    const t = await testCore({ device: 'Mac' });
    const local = memory();
    const before = await t.task({ title: 'Before' });
    expect(await renameDevice(local, t.ctx, '  Studio  ')).toBe('Studio');
    expect(await deviceLabel(local, 'Mac')).toBe('Studio');
    const after = await t.task({ title: 'After' });
    expect((await readTask(t, before)).created_by).toBe('Mac');
    expect((await readTask(t, before)).updated_by).toBe('Mac');
    expect((await readTask(t, after)).created_by).toBe('Studio');
  });

  it('[DATA-09] a label kept that this version refuses, a reserved one an older version kept among them, reads as none (lesson 6)', async () => {
    for (const kept of ['repair', 'agent:Hermes', ' Agent:x ', '', 'x'.repeat(41), 42, null]) {
      const local = memory();
      await local.set('device_label', kept);
      expect(await deviceLabel(local, 'Mac'), String(kept)).toBe('Mac');
    }
    const local = memory();
    await local.set('device_label', ' Hermes '); // reserved by 0.10.1 and earlier, a device's name since ADR 250
    expect(await deviceLabel(local, 'Mac')).toBe('Hermes');
  });

  it('[CMD-48] a name another window kept is followed: it signs the writes from then on; none kept changes nothing', async () => {
    const t = await testCore({ device: 'Mac' });
    const local = memory();
    expect(await followDeviceLabel(local, t.ctx)).toBeUndefined();
    expect(t.ctx.device).toBe('Mac');
    await renameDevice(local, { ...t.ctx }, 'Studio'); // another window's rename: its own context, the same device's values
    expect(await followDeviceLabel(local, t.ctx)).toBe('Studio');
    const after = await t.task({ title: 'After' });
    expect((await readTask(t, after)).created_by).toBe('Studio');
  });

  it('[CMD-48] a refused name changes nothing', async () => {
    const t = await testCore({ device: 'Mac' });
    const local = memory();
    await expect(renameDevice(local, t.ctx, 'repair')).rejects.toThrow('“repair” is kept for the app’s own changes.');
    expect(t.ctx.device).toBe('Mac');
    expect(await deviceLabel(local, 'Mac')).toBe('Mac');
  });
});

describe('[AGENT-31] an agent token’s name', () => {
  it('[AGENT-31] is a name a device could have, unique among the live tokens ignoring case and spaces', () => {
    expect(agentNameProblem('Hermes', ['Claude Code'])).toBeNull();
    expect(agentNameProblem('  Hermes ', [])).toBeNull();
    expect(agentNameProblem('hermes', [' Hermes'])).toBe('A token is already called “hermes”.');
    expect(agentNameProblem('agent:Hermes', [])).toBe(labelProblem('agent:Hermes'));
    expect(agentNameProblem('', [])).toBe('This device needs a name.');
    expect(agentNameProblem('x'.repeat(41), [])).not.toBeNull();
  });
});
