// What a picker lists (PickerDialog): one item shape for every list built in ui logic and the store (R-07).

export interface PickerItem {
  value: string;
  label: string;
  /** Right-aligned hint, e.g. a shortcut or a date. */
  hint?: string;
  group?: string;
  /** Shown checked (for multi-pick lists such as tags). */
  checked?: boolean;
  /** [CMD-31] Shown only once something is typed that it matches (the palette's views and tasks). */
  searchOnly?: boolean;
  /** Shown but can't be picked (e.g. why the typed text can't be a tag, [CMD-34]). */
  disabled?: boolean;
}
