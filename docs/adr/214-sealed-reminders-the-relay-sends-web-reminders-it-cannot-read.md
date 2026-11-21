# 214. Sealed reminders: the relay sends the web app's reminders at their time, unable to read them

- Status: **proposed** (2026-11-21; the owner asked for it beside ADR 213, to choose between them or take both later)
- Date: 2026-11-21
- Amends: ADR 005 (the relay, which already exists, also sends reminders at set times); ADR 200 decision 45 (the web app shows reminders, on a switch, where its browser can)

## Context

The web app shows no reminders ([UI-107], the owner's words of OQ-29): a browser can't schedule a notification for later (Chrome's trial of notification triggers ended unshipped), and it may show one only when a push arrives, each push shown at once (Safari stops delivering to a web app that receives pushes and shows nothing; Chrome shows a notice of its own instead). ADR 016 left the door open: "Web Push would need a push server… for example a small push sender."

ADR 213 (proposed) wakes the native iOS app with a push that carries nothing, so the app plans its own reminders. That can't serve a browser: woken, a page would have to show something at once, not two hours later. A browser can show a reminder at its time only if a push arrives at that time, so something on a server must know the time. What it need not know is the reminder. Web Push encrypts each message for the browser that subscribed (RFC 8291: the subscription's public key `p256dh` and secret `auth`); whoever has those can encrypt, not only the sender. So a device of the account can seal each reminder for another device and hand the relay the ciphertext and its time; the relay sends it then and can't read it; the push service (Apple's, Google's, Mozilla's) can't either.

This reaches the web app installed on the iPhone's and the iPad's Home Screen (iOS 16.4 and later), on Android, and in desktop browsers while they run (on a desktop, most browsers show pushes only while open). A visible push isn't rationed as a silent one is, and arrives after the app is swiped away. Web Push needs no Apple developer account: the relay signs with a key of its own (VAPID), so a relay anyone runs can do it, as the open-source rule asks.

The price: the relay learns when each reminder of each such device fires, how many there are, and when they change, where today it learns only when the account is written.

## Decision

1. **Per device, on a switch, in the web app.** The web app's Settings → Notifications gains *Notify on this device* as the native apps have it ([UI-106]): off until turned on there; turning it on asks the browser for permission and subscribes to push with the relay's public key; turning it off unsubscribes and tells the relay. Where the browser can't (Safari in a tab on iOS, which offers push only to a Home Screen web app; a browser without the Push API; a relay without push), the section says why, in the owner's words. With the switch, one line in the owner's words says the cost, for example: "Reminders reach this browser through your sync server, which learns when they fire but never what they say." The native apps are unchanged: they plan with their OS, which leaks nothing.
2. **The device's address, sealed for the account, kept on the relay.** A device with the switch on registers with the relay: an id of its own (random, made when the switch is turned on), the push endpoint in the clear (the relay must send to it), and a record sealed with a key derived from the account's secret for this purpose alone: the subscription's `p256dh` and `auth`, and the device's time zone. Registering proves the owner by the write key, as ADR 213 decision 3 (`validateWriteKey`). The device registers again at each start when its subscription or zone has changed (a write to the relay, not to the account: §4 rule 4 is untouched). Because the record is sealed with the account's key, a relay can't put a key of its own in it to read the reminders; it can only fail to deliver, which it always could. Nothing is added to the synced data.
3. **Every device plans for every registered device.** After each change, on the planner's triggers ([UI-108]), a device online and up to date with the relay (`upToDateSince` after the change) reads the owner's registered devices from the relay, opens each record, and plans each one with core's planner (`upcomingReminders`, in that device's zone: the same 7 days, the same 60 and 7 morning summaries, the same words [UI-105]). It seals each reminder for that device (RFC 8291, `aes128gcm`, with WebCrypto, injected into core so it is tested in Node) and uploads the device's whole plan, replacing the last, but only when the plan differs from what this device last uploaded for it (a hash kept on this device). A web device plans for itself the same way. The native apps plan for the web devices too, whether or not their own switch is on, so a Mac app left running keeps a phone's web app current.
4. **Last upload wins, and the devices converge.** Two devices may upload plans for the same device from different states. Each plans only after a sync round, and each plans again when sync brings it a change, so once sync has carried a change to every planning device that is online, they upload the same plan, give or take the edge of the 7 days. A test of the real flow shows it: two replicas on the sync harness, a change on one, the relay's stored plan for a third device right after both have synced.
5. **The relay sends at the time.** It keeps each device's plan (times and ciphertexts) in its data folder (Node's `node:sqlite`, no new dependency) and, at each time, posts the ciphertext to the endpoint with its VAPID signature (ES256, Node's `crypto`), `Urgency: high` and a TTL of one hour. After a restart it sends what came due while it was down if under an hour late, and drops the rest. A device whose endpoint answers 404 or 410 is unregistered, its plan deleted. Registrations unrefreshed for 30 days are forgotten, and everything goes with `deleteOwner` (ADR 152). Without a VAPID key in its settings, the relay offers no push, and the web app says so.
6. **The service worker shows it.** The browser decrypts the push; the web app's service worker shows it with the payload's title and body and, on a click, opens the task or Today as a native reminder does ([UI-110]). A push whose payload is unreadable or isn't a reminder still shows a plain notification ("Cinnabar reminder"), since a push shown as nothing would cost the subscription.
7. **What anyone learns.** The relay: per web device with the switch on, its push endpoint and the time of each planned reminder (up to 67 in 7 days), so also the morning time (a summary at the same minute each day) and roughly the zone; and when plans change, which follows the write times it already sees. The push service: that a push reached the browser, and when. Nobody on a server: a title, a task, a kind or the zone itself. A new spec ID in `docs/spec/sync-security.md` says this, and Settings' line says it in plain words. After a reminder is shown, the OS keeps its title outside the encryption, as [UI-106] already says for the native apps.
8. **Independent of ADR 213.** Both can be accepted: this for the web app, ADR 213 for the native iOS app's own planning. They share the relay's registration and its write-key proof, built once.

## Considered, not chosen

- **Leaving the web app without reminders** ([UI-107] as it is): no leak, and the native apps cover the Mac, the iPhone and the iPad. The choice this ADR puts to the owner.
- **The native iOS app on sealed reminders too** (APNs visible pushes, decrypted on the phone by a notification service extension): the strongest delivery on iOS, after a swipe-away too, but a second Xcode target, the account's key shared with it through the keychain, and the same leak, where ADR 213 or refresh leaks nothing.
- **Each device's address in the synced data:** devices would write their own row at start-up when the subscription changed, against §4 rule 4, and a schema change to carry it; the sealed record on the relay does the same without either.
- **Decoy pushes to hide the times:** each push must be shown, so a decoy would be a notification the person sees.
- **The relay encrypting the pushes:** it would read every reminder.

## Where this lives

Core: planning for another device's zone (`upcomingReminders` already takes the zone), the sealing behind an injected crypto, the payload's shape; a new owner row in `docs/owners.md` for planning for other devices. The page: the switch and the subscription in the web build's notifier (`apps/app/src/host.ts`'s browser kind gains push where offered), the upload beside `apps/app/src/state/reminders.ts`; the key derivation beside the account's owner (the app layer, where Evolu is). The service worker: the PWA's (`apps/app/vite.config.ts`), its push and click handlers. The relay: `infra/relay/` (registration, plans, the sender, VAPID), its README and `docs/runbooks.md`. Spec: [UI-105]–[UI-110] (the web app joins them), [UI-107] rewritten, the new ID in `docs/spec/sync-security.md`. Tests and code naming [UI-107] change with it (`git grep -n '\[UI-107\]'`).

## Sync impact

None in the account: nothing new is synced, and planning writes nothing synced ([UI-108]). The relay keeps the registrations and plans outside the owner's data, and `deleteOwner` removes them with it.

## Consequences

- The web app reminds on every platform whose browser has Web Push, with a delivery as good as a native app's alert, after the app is closed or swiped away; Android and Linux get reminders without native apps.
- A phone's web app reminds of changes made elsewhere as soon as any online device has planned them, with no wake needed: better than the native app under ADR 208 alone.
- If no device of the account runs for 7 days, the plans run out, as a native app's do.
- The relay becomes a scheduler that sends on time, and learns reminder times: the first weakening of "the relay knows nothing but when you write". Per device, by choice, said where the switch is.
- The largest of the reminder designs: a service worker's push, a sealed record and key derivation, planning for others with a converging upload, a scheduler on the relay.

## Revisit if

Browsers ship scheduled notifications (the web app would plan locally, no relay); Safari or Chrome change how they treat pushes; or the owner prefers no leak at all (closed unbuilt, [UI-107] stays).
