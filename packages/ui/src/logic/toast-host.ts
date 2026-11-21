// [UI-88] D76: where the toasts are drawn. A modal hides everything outside it from a screen reader and blocks presses
// there, and on the phone it stands on the bottom a toast stands on; so a modal that stays open while its commands run
// hosts the toasts while it is up, in its flow above its contents: each one that calls `useToastHost` (the quick-add
// sheet, a picker that keeps open after a pick, and on the phone the Add a device and sync sheets, whose Copy says so). One toast stack, moved there and back (`Toast.vue`), so its live region and its holds are never a second copy.
import {
  computed,
  inject,
  onBeforeUnmount,
  provide,
  shallowRef,
  watchEffect,
  type ComputedRef,
  type InjectionKey,
} from 'vue';

/** The modals that host the toasts, the innermost last: it has them, and when it goes the one under it has them again. */
export function toastHosts<T>() {
  const claims = shallowRef<readonly T[]>([]);
  return {
    host: computed(() => claims.value.at(-1) ?? null),
    claim: (el: T) => void (claims.value = [...claims.value.filter((c) => c !== el), el]),
    release: (el: T) => void (claims.value = claims.value.filter((c) => c !== el)),
  };
}

type Hosts = ReturnType<typeof toastHosts<HTMLElement>>;
const TOAST_HOSTS: InjectionKey<Hosts> = Symbol('toast hosts');

/** The app's root: the hosts, for the toasts and the modals below it. */
export function provideToastHost(): void {
  provide(TOAST_HOSTS, toastHosts<HTMLElement>());
}

/** The toasts' own: the modal they are drawn in now, if any. */
export const useToastPlace = (): ComputedRef<HTMLElement | null> | null => inject(TOAST_HOSTS, null)?.host ?? null;

/** A modal's: it hosts the toasts in `el` while `el` is drawn and `on()` holds. */
export function useToastHost(el: () => HTMLElement | null | undefined, on: () => boolean = () => true): void {
  const hosts = inject(TOAST_HOSTS, null);
  if (!hosts) return; // a story without the app's root: no toasts there either
  let mine: HTMLElement | null = null;
  const release = () => {
    if (mine) hosts.release(mine);
    mine = null;
  };
  watchEffect(
    () => {
      const e = on() ? (el() ?? null) : null;
      if (e === mine) return;
      release();
      if (e) hosts.claim((mine = e));
    },
    { flush: 'post' },
  ); // once `el` is in the page
  onBeforeUnmount(release);
}
