// [EXP-01] [UI-91] Saving a file for the person (the JSON export), out of App.vue: the one owner of "share or download"
// (ADR 172 decision 6).
import { invoke } from '@tauri-apps/api/core';
import { DOWNLOAD_URL_MS } from '@cinnabar/ui/logic';
import type { ReportError } from './errors';

/** Saves text as a file through the browser (the Tauri webview downloads it too). */
export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);
}

/** What `saveFile` asks of the window: the main pointer, the browser's share sheet, the shell's Save dialog, and the download it falls back on, if the host has one the person sees. */
export interface FileHost {
  finger: () => boolean;
  /** The share sheet when a file is saved, if the browser has one: read then, not at the start. */
  share: () => Pick<Navigator, 'canShare' | 'share'> | undefined;
  /** [UI-91] The Mac app's Save dialog through the shell, which writes the file: whether it was saved (false: closed unsaved); none elsewhere. */
  saveDialog?: ((name: string, text: string) => Promise<boolean>) | undefined;
  /** [UI-91] The browser's download; none where the web view gives no sign that it honours one (the iOS app, `Host.downloads`). */
  download: ((name: string, text: string) => void) | undefined;
  /** Reports why a share sheet failed (`reportError`): the person is told only that it didn't open, or gets the download. */
  report: ReportError;
}

/**
 * What saving came to: the file saved (written, shared, or handed to the download), the person closed the dialog or
 * sheet, or the sheet didn't open where there is no download to fall back on (`unsaved`: the file may not exist).
 */
export type Saved = 'saved' | 'closed' | 'unsaved';

/**
 * [UI-91] The Mac app: its Save dialog, the shell writing the file. Under a finger, where the browser can share the file
 * (an iPhone, an iPad), or where the host has no download (the iOS app, an iPad with a trackpad included), the share
 * sheet (Save to Files, AirDrop, Mail); everywhere else, a desktop browser that could share
 * included, the download, which says no more once handed over. The person closing the dialog or sheet (`AbortError`) is
 * their choice, not an error; a share refused (iOS wants it within a tap, and the export is read first, so a long one can
 * outlast it: `NotAllowedError`), or failing otherwise, is logged with its cause and downloads the file instead, so it is never lost; where the host
 * has no download the person sees (the iOS app), it answers `unsaved` rather than claim a file that may not exist. A write the shell
 * couldn't make rejects, with its reason. Not awaited inside a job: the dialog stays open as long as the person likes,
 * and the queue goes on.
 */
export function saveFile(host: FileHost): (name: string, text: string) => Promise<Saved> {
  return async (name, text) => {
    if (host.saveDialog) return (await host.saveDialog(name, text)) ? 'saved' : 'closed';
    const sheet = host.finger() || !host.download ? host.share() : undefined;
    const file = sheet ? new File([text], name, { type: 'application/json' }) : null;
    if (!sheet || !file || !sheet.canShare?.({ files: [file] })) return downloaded(host, name, text);
    return sheet.share({ files: [file] }).then(
      (): Saved => 'saved',
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return 'closed';
        host.report('the share sheet failed', e);
        return downloaded(host, name, text);
      },
    );
  };
}

const downloaded = (host: Pick<FileHost, 'download'>, name: string, text: string): Saved => {
  if (!host.download) return 'unsaved';
  host.download(name, text);
  return 'saved';
};

/** [UI-91] The Mac app's Save dialog: the shell's `save_export`, which shows it, writes the file, and answers whether it did. */
export const shellSaveDialog = (name: string, text: string): Promise<boolean> =>
  invoke<boolean>('save_export', { name, text });
