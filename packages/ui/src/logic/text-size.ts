// [UI-94] ADR 184: this device's text size, applied on the root as `--title-size` (tokens.css scales the type and the
// rows by it). The size is held here only, reactively, so Settings reads it from its host, as the theme's (R-11).
import { readLocal, TEXT_SIZE, TEXT_SIZES, writeLocal } from '@cinnabar/core';
import { shallowRef } from 'vue';
import type { LocalStore } from './theme';

export interface TextSizeHost {
  /** Sets `--title-size` on the document element: a task title's size in pixels. */
  setTextSize: (size: number) => void;
}

/** Applies the kept size, or the default (D69: always set, so one path draws every size). Returns its reader and setter. */
export async function startTextSize(host: TextSizeHost, local: LocalStore) {
  /** As kept; none kept, or one that doesn't read, is the default. */
  const kept = async (): Promise<number> => (await readLocal(local, TEXT_SIZE)) ?? TEXT_SIZES.default;
  const size = shallowRef(await kept());
  const apply = () => host.setTextSize(size.value);
  apply();
  return {
    /** Reactive: a computed or a template that reads it follows a change. */
    get size() {
      return size.value;
    },
    /** [CMD-54] Keeps `next` on this device; `null` forgets the choice, so the default shows (ADR 184 decision 4). */
    async set(next: number | null) {
      await writeLocal(local, TEXT_SIZE, next);
      size.value = next ?? TEXT_SIZES.default;
      apply();
    },
    /** ADR 167: the size as kept now, which another window may have changed. */
    async follow() {
      size.value = await kept();
      apply();
    },
  };
}

/** The browser implementation of TextSizeHost. */
export const browserTextSizeHost = (doc: Document): TextSizeHost => ({
  setTextSize: (size) => doc.documentElement.style.setProperty('--title-size', String(size)),
});
