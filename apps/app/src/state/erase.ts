// [UI-93] [CMD-53] Erasing this device's data (ADR 176): the question, and what the command calls. The erase itself is
// the account's (`storage.ts`, `eraseAccount`), which reloads onto the new account or says why nothing was erased.
import { createContext, eraseOffersExport, eraseQuestion, seedNewAccount, type SyncShown } from '@cinnabar/core';
import { computed, type ComputedRef } from 'vue';
import type { SectionDeps } from '../runner';
import type { AppState } from './app-state';
import type { SyncAccount } from './sync';

export function createErase(
  d: Pick<SectionDeps, 'core' | 'post' | 'run'> & {
    state: AppState;
    account: Pick<SyncAccount, 'erase'>;
    shown: ComputedRef<SyncShown>;
  },
) {
  const { state } = d;
  /** [UI-93] The question as ConfirmDialog shows it: core's words, *Erase* drawn as destructive, *Export first* until the relay has every change. */
  const question = computed(() => {
    const q = eraseQuestion(state.sync.relay !== null);
    return {
      title: q.message,
      message: q.message,
      detail: q.detail,
      exportFirst: eraseOffersExport(d.shown.value.tone),
      choices: [{ value: 'erase', label: q.erase, danger: true }],
    };
  });
  return {
    question,
    ui: { askErase: () => void (state.eraseAsk = true) },
    device: {
      /** Only while its question is open: a *Cancel* queued before the answer closed it. The new account gets its built-in views and home time zone as a first launch's does ([VIEW-02], [DATA-42]). */
      eraseData: async () => {
        if (!state.eraseAsk) return;
        state.eraseAsk = false;
        await d.account.erase((storage) =>
          seedNewAccount(createContext({ storage, device: d.core.device, clock: d.core.clock })),
        );
      },
    },
    actions: {
      // arch-exception(command-wrapper-action): a question's answer; ConfirmDialog's choices are values, not commands (ADR 164)
      erase: () => d.run('data.erase', { confirmed: true }),
      cancel: () => d.post(() => void (state.eraseAsk = false), 'Keep this device’s data'),
    },
  };
}
