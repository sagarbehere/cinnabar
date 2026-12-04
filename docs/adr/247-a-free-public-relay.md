# 247. One relay for everyone: a free public relay on the second VPS, until paid sync

- Status: **proposed** (the owner, 2026-12-04: "I don't yet know if I want to implement this right now", written down so the thinking is kept; built only after the owner settles the open points and accepts it)
- Date: 2026-12-04
- Relates to: ADR 135 (the relay on the VPS), ADR 137 (sync on a device), ADR 152 (deleting an account's data from the relay, deferred), ADR 153 (one Evolu protocol across the running copies), [SYNC-19], [SYNC-20]

## Context

The owner's relay admits only the owner ids in its settings (`CINNABAR_RELAY_OWNERS`, [SYNC-20]); today that is the owner and his family. Anyone else syncs by running their own relay (`infra/relay`). The owner may offer paid hosted sync once Cinnabar has enough users to be worth it, but doesn't know whether anyone will pay. Until then he'd like to offer free sync to the few people who might want it, as long as it can't hurt him legally or financially. The website already has a hosted-sync sign-up list (a form with Cloudflare's Turnstile check, storing an address and a time in a D1 database); on 2026-12-03 it held no addresses.

Options weighed in the conversation (2026-12-03 and 2026-12-04):
- **The first VPS**, which runs the owner's relay, Hermes and development work: rejected; strangers' traffic would share a machine with the owner's own sync.
- **Oracle Cloud's Always Free tier**: no charge while the account isn't upgraded, but free machines are reclaimed when idle (a small relay may look idle), free Arm capacity is often unavailable, and free accounts are reported closed without explanation.
- **Evolu's public relay** (`free.evoluhq.com`, as understood): meant for trying Evolu out; using it for Cinnabar's users depends on Evolu's terms and goodwill.
- **Cloudflare Workers and Durable Objects**: free and safe on cost, but Evolu's relay would have to be ported, a large piece of work for a service that may be dropped.
- **Google Cloud's free micro machine**: needs a billing account and charges past about 1 GB of outgoing traffic a month.
- **The second VPS** (SSD Nodes, prepaid for about 1.5 more years from 2026-12-04, IPv6 only, running Plausible and an unused bookmarking service): already paid for, and reachable over IPv4 through Cloudflare. Chosen below.

The owner then asked (2026-12-04) whether his own sync could move to the free relay too, so one relay serves everyone. Weighed: his data is no less safe (every device holds it all, and the relay holds only encrypted data), but his sync then shares the free service's fate (abuse, overload, Cloudflare or the host stopping the machine) and its end date; in exchange there is one relay to upgrade and watch instead of two, and he uses the free relay every day, so he meets its problems first. Moving an account is changing the relay address on each device once they have all synced; the new relay fills from the devices.

The website sends no email (its sign-up form only stores an address). The owner's mail is hosted at Fastmail, with SPF, DKIM and DMARC (`p=quarantine`) set for cinnabar.app (checked 2026-12-04).

What the relay has today (`infra/relay`): Evolu's relay with an owner gate in front of the WebSocket upgrade (400 without an owner id, 401 for one not listed, `refusals.ts`); a storage quota per owner (`CINNABAR_RELAY_MAX_OWNER_BYTES`, 100 MB by default, through Evolu's `isOwnerWithinQuota`); `GET /version`; a systemd service under its own user with `ProtectSystem=strict` and `MemoryMax=512M`, behind a Cloudflare Tunnel. The admitted owners are read from the environment once, at start. Evolu's relay storage has `deleteOwner(ownerId)` (ADR 152). The app already takes any relay a person types ([SYNC-19]; no build names a default, B-38), and its policy allows `wss:` to any host ([SYNC-18]), so a second relay needs no change to the app.

Cinnabar is local-first: every device holds all of its account's data. A relay that stops, or deletes an account, loses nobody's tasks; sync stops until the person chooses another relay.

## Decision (proposed)

1. **Where:** the second VPS, behind its own Cloudflare Tunnel on its own hostname (no open ports; people on IPv4 reach it through Cloudflare). The unused bookmarking service is removed first; the machine gets automatic security updates and key-only SSH.
2. **One relay for everyone:** the owner's own accounts (his and his family's, and Hermes, ADR 010) move to it from the first VPS's relay. They are admitted by the settings list as today, never by a code, and are exempt from the storage quota and from the deletion of unseen accounts. The first VPS's relay stays installed but idle for a month after the move, a fallback one address change away, then is removed.
3. **How it runs:** the same relay code, as a systemd service under its own user with the existing hardening and limits (`install.sh`, `cinnabar-relay.service`), not a Docker container (open point F).
4. **Who gets in:** a person signs up on the website (the existing form and its Turnstile check, reworded), and the page then shows them a **signed, single-use access code**; nothing is emailed, so the website needs no way to send mail. On the relay's own page (`/admit`, a small form) they paste the code and their owner id (Settings → Sync shows it); the relay checks the code's signature with a key it shares with the website's sign-up function, records the code as used, and admits the owner id from then on. The address is not verified: a false one only means its owner misses the notices. A cap on new admissions a day (which, with the Turnstile check, is what limits sign-ups, since an unverified address can't limit codes to one each); a setting that stops new admissions at once.
5. **No link between an address and an account** (the owner's question, 2026-12-04): the website keeps the address and the time, never the code; the relay keeps the admitted owner id and that a code was used, never the address. Neither alone, nor the two together, can say whose account is whose. Notices go to everyone on the list; a person asking for their data's deletion gives their owner id themselves.
6. **Limits** (for admitted-by-code owners; the owner's accounts are exempt): the storage quota per owner (open point A); a cap on connections per owner per minute at the upgrade gate (open point B); an owner unseen for a set time has its data deleted from the relay with `deleteOwner` and stays admitted, so its devices upload their copy again when they return (open point C).
7. **What people are promised:** free, best effort, no guarantee of availability or speed; free until at least a stated date (open point D), with at least 60 days' notice by email before it closes or becomes paid. Email is used only for these notices, and a person can take their address off the list.
8. **Notices are sent by hand,** from the owner's Fastmail address (support@cinnabar.app), every address in BCC: a handful of messages over the service's life. A sending service (Resend, Brevo or Postmark, each with a free plan) only if the list outgrows that (open point I).
9. **The words:** a short terms page for the free relay (no warranty, no liability, may change or stop), and a section of the privacy policy (what the relay sees: owner ids, sizes, times and IP addresses, never content; what the sign-up list keeps; how long; how to have either deleted). Both are read by a lawyer before launch (open point E). The App Store privacy answers are checked again; sign-up happens only on the website, never in the app.

## What the relay needs

- **Admissions that persist and grow while it runs:** today the list is read from the environment at start. The free relay keeps its admitted owners in its own store (beside Evolu's database), read by the gate on every upgrade; the environment's list stays for a private relay like the owner's.
- **`/admit`:** a small page and its `POST`: verify the code's signature and expiry, refuse a code already used, apply the daily cap and the stop setting, admit the owner id. Answered by the same gate that answers `/version` (`refusals.ts`).
- **The connection cap per owner** at the upgrade gate.
- **Last seen per owner**, recorded at each admitted upgrade, and a daily job deleting owners unseen for the set time (`deleteOwner`, the relay's own storage).
- **A mode setting** so one codebase runs both relays: a private relay (the list from the environment, as now) or a public one (admissions as above).
- **On the website:** the sign-up function, after its Turnstile check and the daily cap, signs a code and returns it to the page, which shows it with the relay's `/admit` address and the steps; it stores only the address and the time. The form's words change from "email me when hosted sync launches" to the free relay's.

## Sync impact

None for the data: the free relay is Evolu's relay with a gate, as the owner's is now. Moving the owner's accounts is the move any person makes between relays ([SYNC-19]): every device synced first, then the address changed on each. One relay follows every Evolu upgrade (ADR 153), as now.

## Consequences

- One relay to update and watch, as now, but answered for to strangers too; the owner's sync stops whenever the free service does (abuse, overload, the host or Cloudflare stopping the machine), losing nothing.
- The machine's prepaid term is also the owner's own sync's horizon: the owner renews it, or moves his accounts again before it ends.
- The admission, quota and last-seen code is what a paid relay needs too: a paid account would raise its limits.
- The free relay's end is a known date, the prepaid term at the latest, unless the owner renews it.

## Open points

- **A.** The storage quota per owner. Recommendation: 25 MB, to be checked against the size of the owner's own account on his relay first (a heavy real account's size has not been measured).
- **B.** The connection cap. Recommendation: 30 upgrades a minute per owner, well above a person's devices reconnecting; and Cloudflare's one free rate-limiting rule on the hostname as a second line.
- **C.** How long an unseen account keeps its data. Recommendation: 180 days, stated in the terms. Before it is built: test that a device returning after its owner's data was deleted uploads its whole copy again.
- **D.** "Free until at least" which date. Recommendation: the end of the prepaid term minus the 60 days' notice.
- **E.** Which lawyer, and in which jurisdiction (the owner is in India; users may be in the EU, whose GDPR applies to their IP addresses and email addresses).
- **F.** systemd or Docker. Recommendation: systemd, as the owner's relay runs and as `install.sh` sets up, with its existing limits; Docker only if the second VPS's Plausible setup makes it the simpler choice there, or later as an image for people running their own relay.
- **G.** SSD Nodes' rule past the monthly traffic allowance (slowed, or charged): checked before launch; if charged, a cap well under the allowance.
- **H.** Whether a public build names the free relay as a default (B-38) or people type its address.
- **I.** When the list would outgrow sending by hand, and which sending service then. Recommendation: a few hundred addresses, or the first notice that bounces in bulk; Resend or Brevo, set up with cinnabar.app's SPF and DKIM.

## Not chosen

- **A link between addresses and accounts**, which would allow a warning to one person (near the quota, about to be deleted): more data held about people, for notices the terms and the app's own refusals can replace.
- **Two relays, the owner's apart from the free one** (the first version of this ADR): his sync kept apart from strangers', at the cost of a second relay to upgrade and watch, and a free relay he doesn't use himself.
- **Emailing the code at sign-up:** it would verify addresses and allow one code per address, but needs a sending service and its account before anyone has signed up.
- **Sign-up inside the app:** it would bring the app's privacy answers into it, and an app change for each change of the service.
