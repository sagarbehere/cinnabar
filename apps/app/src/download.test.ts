import { describe, expect, it, vi } from 'vitest';
import { saveFile, type FileHost } from './download';

/** A window: its pointer, a share sheet that can share files (or not) and answers `outcome`, and a download recorded. */
function host(o: {
  finger: boolean;
  canShare?: boolean;
  outcome?: 'shared' | 'AbortError' | 'NotAllowedError' | null;
  dialog?: (name: string, text: string) => Promise<boolean>;
  /** The host has a download the person sees (`Host.downloads`): a browser's, not the iOS app's. */
  downloads?: boolean;
}) {
  const downloaded: string[] = [];
  const shared: File[] = [];
  const reported: unknown[] = [];
  const share =
    o.outcome === null
      ? undefined
      : {
          canShare: (data?: ShareData) => (o.canShare ?? true) && !!data?.files?.length,
          share: vi.fn(async (data?: ShareData) => {
            shared.push(...(data?.files ?? []));
            if (o.outcome && o.outcome !== 'shared') throw new DOMException('no', o.outcome);
          }),
        };
  const h: FileHost = {
    finger: () => o.finger,
    share: () => share,
    saveDialog: o.dialog,
    download: (o.downloads ?? true) ? (name) => void downloaded.push(name) : undefined,
    report: (_what, error) => void reported.push(error),
  };
  return { save: saveFile(h), downloaded, shared, share, reported };
}

describe('[UI-91] the export, shared or downloaded', () => {
  it('[UI-91] under a finger, where files can be shared, hands the file to the share sheet', async () => {
    const h = host({ finger: true, outcome: 'shared' });
    expect(await h.save('cinnabar-2026-11-01.json', '{}')).toBe('saved');
    expect(h.shared.map((f) => [f.name, f.type])).toEqual([['cinnabar-2026-11-01.json', 'application/json']]);
    expect(h.downloaded).toEqual([]);
  });

  it('[UI-91] with a mouse, a desktop browser that could share included, downloads it', async () => {
    const h = host({ finger: false, outcome: 'shared' });
    expect(await h.save('x.json', '{}')).toBe('saved'); // handed to the download, which says no more
    expect([h.share?.share.mock.calls.length, h.downloaded]).toEqual([0, ['x.json']]);
  });

  it("[UI-91] a browser that can't share files, or has no share sheet, downloads it", async () => {
    for (const h of [host({ finger: true, canShare: false }), host({ finger: true, outcome: null })]) {
      expect(await h.save('x.json', '{}')).toBe('saved');
      expect(h.downloaded).toEqual(['x.json']);
    }
  });

  it('[UI-91] the sheet closed by the person is their choice; a share refused downloads instead, so the file is never lost', async () => {
    const closed = host({ finger: true, outcome: 'AbortError' });
    expect([await closed.save('x.json', '{}'), closed.downloaded]).toEqual(['closed', []]);
    const refused = host({ finger: true, outcome: 'NotAllowedError' });
    expect([await refused.save('x.json', '{}'), refused.downloaded]).toEqual(['saved', ['x.json']]);
  });

  it('[UI-91] the Mac app: its Save dialog alone, saved or closed; a write the shell couldn’t make rejects with its reason', async () => {
    const asked: string[] = [];
    const saved = host({
      finger: false,
      outcome: 'shared',
      dialog: async (name, text) => (asked.push(`${name} ${text}`), true),
    });
    expect([await saved.save('x.json', '{}'), asked, saved.downloaded, saved.share?.share.mock.calls.length]).toEqual([
      'saved',
      ['x.json {}'],
      [],
      0,
    ]);
    const closed = host({ finger: false, dialog: async () => false });
    expect([await closed.save('x.json', '{}'), closed.downloaded]).toEqual(['closed', []]);
    const failed = host({
      finger: false,
      dialog: async () => {
        throw new Error('You don’t have permission to save the file.');
      },
    });
    await expect(failed.save('x.json', '{}')).rejects.toThrow('permission');
    expect(failed.downloaded).toEqual([]);
  });

  it('[UI-91] the iOS app, with no download the person sees: a sheet that didn’t open, or none, is unsaved, never “saved”', async () => {
    for (const h of [
      host({ finger: true, outcome: 'NotAllowedError', downloads: false }),
      host({ finger: true, canShare: false, downloads: false }),
      host({ finger: true, outcome: null, downloads: false }),
    ])
      expect([await h.save('x.json', '{}'), h.downloaded]).toEqual(['unsaved', []]);
    const shared = host({ finger: true, outcome: 'shared', downloads: false });
    expect(await shared.save('x.json', '{}')).toBe('saved');
    const closed = host({ finger: true, outcome: 'AbortError', downloads: false });
    expect(await closed.save('x.json', '{}')).toBe('closed');
  });

  it('[UI-91] a share sheet that failed is logged with its cause, whatever follows; one the person closed is not', async () => {
    for (const downloads of [false, true]) {
      const failed = host({ finger: true, outcome: 'NotAllowedError', downloads });
      await failed.save('x.json', '{}');
      expect(failed.reported.map((e) => (e as DOMException).name)).toEqual(['NotAllowedError']);
    }
    const closed = host({ finger: true, outcome: 'AbortError', downloads: false });
    await closed.save('x.json', '{}');
    expect(closed.reported).toEqual([]);
  });

  it('[UI-91] the iOS app with a trackpad or mouse (an iPad) still uses the share sheet, its only way to save', async () => {
    const h = host({ finger: false, outcome: 'shared', downloads: false });
    expect([await h.save('x.json', '{}'), h.shared.length]).toEqual(['saved', 1]);
  });
});
