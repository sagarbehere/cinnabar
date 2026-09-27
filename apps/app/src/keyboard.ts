// Turns key presses into the registry's key notation and runs the matching command ([CMD-06]).

/** "Mod+K", "Shift+N", "ArrowDown", "#"… Mod is ⌘ on macOS and Ctrl elsewhere. */
export function keyString(e: KeyboardEvent, platform: 'mac' | 'other'): string | null {
  if (['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) return null;
  const mod = platform === 'mac' ? e.metaKey : e.ctrlKey;
  let key = e.key === ' ' ? 'Space' : e.key;
  const letter = /^[a-z]$/i.test(key);
  if (letter) key = key.toUpperCase();
  // Printable symbols already include Shift ("#", "?"), so Shift isn't part of their name.
  const symbol = key.length === 1 && !letter && !/\d/.test(key);
  const parts = [e.shiftKey && !symbol ? 'Shift' : '', mod ? 'Mod' : '', e.altKey ? 'Alt' : ''].filter(Boolean);
  // Alt changes the character on macOS (⌥↑ is fine, ⌥N isn't); use the physical key for letters.
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  return [...parts, key].join('+');
}

export const isTextField = (el: Element | null) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);
