import { describe, expect, it, vi } from 'vitest';
import { saveFile, type FileHost } from './download';

/** A window: its pointer, a share sheet that can share files (or not) and answers `outcome`, and a download recorded. */
function host(o: { finger: boolean; canShare?: boolean; outcome?: 'shared' | 'AbortError' | 'NotAllowedError' | null }) {
  const downloaded: string[] = [];
  const shared: File[] = [];
  const share = o.outcome === null ? undefined : {
    canShare: (data?: ShareData) => (o.canShare ?? true) && !!data?.files?.length,
    share: vi.fn(async (data?: ShareData) => {
      shared.push(...(data?.files ?? []));
      if (o.outcome && o.outcome !== 'shared') throw new DOMException('no', o.outcome);
    }),
  };
  const h: FileHost = { finger: () => o.finger, share: () => share, download: (name) => void downloaded.push(name) };
  return { save: saveFile(h), downloaded, shared, share };
}
const settled = () => new Promise((done) => setTimeout(done, 0));

describe('[UI-91] the export, shared or downloaded', () => {
  it('[UI-91] under a finger, where files can be shared, hands the file to the share sheet', async () => {
    const h = host({ finger: true, outcome: 'shared' });
    h.save('cinnabar-2026-11-01.json', '{}');
    await settled();
    expect(h.shared.map((f) => [f.name, f.type])).toEqual([['cinnabar-2026-11-01.json', 'application/json']]);
    expect(h.downloaded).toEqual([]);
  });

  it('[UI-91] with a mouse, a desktop browser that could share included, downloads it', async () => {
    const h = host({ finger: false, outcome: 'shared' });
    h.save('x.json', '{}');
    await settled();
    expect([h.share?.share.mock.calls.length, h.downloaded]).toEqual([0, ['x.json']]);
  });

  it('[UI-91] a browser that can\'t share files, or has no share sheet, downloads it', async () => {
    for (const h of [host({ finger: true, canShare: false }), host({ finger: true, outcome: null })]) {
      h.save('x.json', '{}');
      await settled();
      expect(h.downloaded).toEqual(['x.json']);
    }
  });

  it('[UI-91] the sheet closed by the person is their choice; a share refused downloads instead, so the file is never lost', async () => {
    const closed = host({ finger: true, outcome: 'AbortError' });
    closed.save('x.json', '{}');
    await settled();
    expect(closed.downloaded).toEqual([]);
    const refused = host({ finger: true, outcome: 'NotAllowedError' });
    refused.save('x.json', '{}');
    await settled();
    expect(refused.downloaded).toEqual(['x.json']);
  });
});
