// [EXP-01] Saving a file for the person (the JSON export), out of App.vue.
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
