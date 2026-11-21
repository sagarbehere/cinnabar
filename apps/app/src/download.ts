// [EXP-01] [UI-91] Saving a file for the person (the JSON export), out of App.vue: the one owner of "share or download"
// (ADR 172 decision 6).
import { invoke } from '@tauri-apps/api/core';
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

/** What `saveFile` asks of the window: the main pointer, the browser's share sheet, the shell's Save dialog, and the download it falls back on. */
export interface FileHost {
  finger: () => boolean;
  /** The share sheet when a file is saved, if the browser has one: read then, not at the start. */
  share: () => Pick<Navigator, 'canShare' | 'share'> | undefined;
  /** [UI-91] The Mac app's Save dialog through the shell, which writes the file: whether it was saved (false: closed unsaved); none elsewhere. */
  saveDialog?: ((name: string, text: string) => Promise<boolean>) | undefined;
  download: (name: string, text: string) => void;
}

/** What saving came to: the file saved (written, shared, or handed to the download), or the person closed the dialog or sheet. */
export type Saved = 'saved' | 'closed';

/**
 * [UI-91] The Mac app: its Save dialog, the shell writing the file. Under a finger, where the browser can share the file
 * (an iPhone, an iPad), the share sheet (Save to Files, AirDrop, Mail); everywhere else, a desktop browser that could share
 * included, the download, which says no more once handed over. The person closing the dialog or sheet (`AbortError`) is
 * their choice, not an error; a share refused (iOS wants it within a tap, and the export is read first, so a long one can
 * outlast it: `NotAllowedError`), or failing otherwise, downloads the file instead, so it is never lost. A write the shell
 * couldn't make rejects, with its reason. Not awaited inside a job: the dialog stays open as long as the person likes,
 * and the queue goes on.
 */
export function saveFile(host: FileHost): (name: string, text: string) => Promise<Saved> {
  return async (name, text) => {
    if (host.saveDialog) return (await host.saveDialog(name, text)) ? 'saved' : 'closed';
    const sheet = host.finger() ? host.share() : undefined;
    const file = sheet ? new File([text], name, { type: 'application/json' }) : null;
    if (!sheet || !file || !sheet.canShare?.({ files: [file] })) return downloaded(host, name, text);
    return sheet.share({ files: [file] }).then(
      (): Saved => 'saved',
      (e: unknown) => (e instanceof DOMException && e.name === 'AbortError' ? 'closed' : downloaded(host, name, text)),
    );
  };
}

const downloaded = (host: Pick<FileHost, 'download'>, name: string, text: string): Saved => {
  host.download(name, text);
  return 'saved';
};

/** [UI-91] The Mac app's Save dialog: the shell's `save_export`, which shows it, writes the file, and answers whether it did. */
export const shellSaveDialog = (name: string, text: string): Promise<boolean> =>
  invoke<boolean>('save_export', { name, text });
