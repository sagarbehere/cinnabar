// [EXP-01] [UI-91] Saving a file for the person (the JSON export), out of App.vue: the one owner of "share or download"
// (ADR 172 decision 6).
import { DOWNLOAD_URL_MS } from '@cinnabar/ui/logic';

/** Saves text as a file through the browser (the Tauri webview downloads it too). */
export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);
}

/** What `saveFile` asks of the window: the main pointer, the browser's share sheet, and the download it falls back on. */
export interface FileHost {
  finger: () => boolean;
  /** The share sheet when a file is saved, if the browser has one: read then, not at the start. */
  share: () => Pick<Navigator, 'canShare' | 'share'> | undefined;
  download: (name: string, text: string) => void;
}

/**
 * [UI-91] Under a finger, where the browser can share the file (an iPhone, an iPad), the share sheet (Save to Files,
 * AirDrop, Mail); everywhere else, a desktop browser that could share included, the download. The person closing the
 * sheet (`AbortError`) is their choice, not an error; a share refused (iOS wants it within a tap, and the export is read
 * first, so a long one can outlast it: `NotAllowedError`), or failing otherwise, downloads the file instead, so it is
 * never lost. Not awaited by its caller: the sheet stays open as long as the person likes, and the queue goes on.
 */
export function saveFile(host: FileHost): (name: string, text: string) => void {
  return (name, text) => {
    const sheet = host.finger() ? host.share() : undefined;
    const file = sheet ? new File([text], name, { type: 'application/json' }) : null;
    if (!sheet || !file || !sheet.canShare?.({ files: [file] })) return host.download(name, text);
    sheet.share({ files: [file] }).catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === 'AbortError')) host.download(name, text);
    });
  };
}
