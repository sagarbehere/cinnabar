import { formatKeys } from '../../../packages/core/src/commands/registry';

/** A key combination as the app shows it on this platform (`Mod+2` → ⌘2 or Ctrl+2), from the same formatter. */
export const shownKeys = (keys: string): string => formatKeys(keys, process.platform === 'darwin' ? 'mac' : 'other');
