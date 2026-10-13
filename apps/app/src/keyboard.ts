// Whether a key press comes from a text field: typing there isn't a shortcut ([CMD-28]).

export const isTextField = (el: Element | null) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);
