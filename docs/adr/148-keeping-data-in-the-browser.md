# 148. Keeping data in the browser: asked for when sync starts, and from Settings → Data

- Status: **accepted (by owner, 2026-10-19, in conversation)**: as written; first settled: ask when sync is set up on this device, and from a button in Settings → Data, of three rendered (Evolu's ask after the first change; only from a button in Settings → Sync); the wording of the three states as rendered (the first wording was too terse and alarming); nothing of it in the Mac app; amended by ADR 168 (Safari's 7-day line); amended 2026-10-22 (the words say "on this device", not "this computer", [UI-40]; accepted (by owner's delegation, 2026-10-20), D40) Decision 2 amended (by owner, 2026-10-31, in conversation): the app installed on an iPhone or iPad asks at launch until its data is kept.
- Date: 2026-10-19
- Amends: ADR 016 (when the web build asks for persistent storage)

## Context

A browser keeps what a site stores on a "best effort" basis: when the computer runs very low on disk space it may delete it. `navigator.storage.persist()` asks it not to; Chrome and Safari decide silently (more readily for an installed app or a site used often), Firefox asks the person. [UI-40] had the web build ask on first launch. Since `@evolu/web` 3.4, Evolu asks by itself after a database's first local change, so in Firefox the question appears right after the first task is added, with no context (B-16). Evolu's own `devicePersistence` tells only whether storage lasts at all (`NotPersisted` in a private window, which [UI-73]'s banner says), not whether the browser agreed to keep it.

The Mac app keeps its data in the app's own folder, as any app does; nothing deletes it to make room, so there is nothing to ask for there.

## Decision

1. **Evolu never asks:** the web platform passes `requestPersistentStorage` as a no-op.
2. **The app asks when sync starts on this device** (*Start syncing*, or *Join* once the joined account is open), after the person's click: the moment the device becomes one they rely on. And whenever the person asks, from Settings → Data. Never on launch or on a first change. **Amended (by owner, 2026-10-31, in conversation: "it's a good idea for iPhone or iPad to ask by itself"):** the app installed on an iPhone's or iPad's Home Screen asks at each launch until the data is protected: iOS shows the person no question and grants it (the owner's iPhone, 2026-10-31: *Protect it* gave *Protected* at once), so asking costs nothing there, and the installed app is what the phone relies on. Elsewhere (a browser that may ask the person, a Safari tab) the rule stands.
3. **Settings → Data, in a browser only**, ends with "Keep your data in this browser" and its state ([UI-40]), words as rendered:
   - *Not yet protected*, button *Protect it*: "Your tasks are saved in this browser, on this computer. Browsers can delete what websites save when the computer runs very low on disk space. Protecting it asks the browser never to delete <app name>’s data for that reason; it then stays until you clear it yourself." and "Your browser may ask you to allow it."
   - *Protected*, no button: "Your tasks are saved in this browser, on this computer, and the browser won’t delete them to make room. They stay until you clear them yourself."
   - *The browser said no*, button *Ask again*: "Your tasks are saved in this browser, on this computer, but the browser may still delete them if the computer runs very low on disk space." and "Some browsers agree only for sites you use often or have installed as an app." with, when this device syncs, "Your synced tasks are also on your relay, so they come back when this device syncs again."
   - The state is read when the section opens: *Protected* when `navigator.storage.persisted()` says so; *The browser said no* when the browser's permission for persistent storage is `denied`, or this launch's last ask came back refused; otherwise *Not yet protected*.
   - In a private window ([UI-73]'s banner, no lasting storage) the block isn't shown: the banner says it.
4. **A command:** *Protect data in this browser* (palette, in a browser only, while not protected), which the button runs.
5. **The words live in core**, beside the command; the state's reading and the asking are the web platform's (`apps/app/src`, ADR 016's small interfaces), behind a function the Mac app answers with "not applicable".

## Where this lives

- Turning Evolu's ask off: `packages/storage/src/evolu/web.ts`.
- Asking and reading the state: `apps/app/src/keep-data.ts` (the browser's half); `apps/app/src/state/keeping.ts` (the state, and every ask, outside the queue), which *Start syncing* calls (`apps/app/src/state/sync.ts`); the join's note written in the joined account by `apps/app/src/storage.ts`; the state shown in `packages/ui/src/components/SettingsScreen.vue`'s Data section.
- Words, tone and the note: `packages/core/src/keeping.ts`; the command in `packages/core/src/commands/data.ts`. (This section corrected 2026-10-19, review F1 of b51eefe: it had named a `storage-words.ts` and put the asks in `sync.ts`.)
- Spec: [UI-40] rewritten; [UI-73] unchanged.

## Sync impact

None: it changes only whether the browser keeps this device's copy.

## Consequences

- In Firefox the question comes when the person has just chosen to sync, or pressed the button; never on a first visit.
- A browser user who never syncs and never presses the button keeps best-effort storage, which a browser clears only when the disk is nearly full.
- B-16 closes.

## Revisit if

Browsers change how they grant it (Safari's PWA rules most of all), or people lose data to eviction anyway.
