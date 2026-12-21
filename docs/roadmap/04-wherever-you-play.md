# 4 · Wherever you play

[Previous, Write your own nightmare](03-write-your-own-nightmare.md) · [All releases](README.md) · [Next, The stories continue](05-the-stories-continue.md)

**Outcome.** The same game can move between a physical table, a Discord call and a hybrid evening. Friends see evidence and hear cues together. The Keeper can continue locally when connectivity fails. Voice and video stay in the group's existing application.

## Release record

Use **Session** for a shared board, projection, room reveals and audio. **Download for tonight** opens the offline reader and the comparison tool. Copyable invitations work without a Discord connection. The [optional bridge](02-05-delivery.md#optional-discord-delivery) stays disabled by default. Mixed-device and real-network pilots remain open.

## 4A · Synchronization and evidence (week 1–3)

1. Build on R2 session IDs, audience grants, event cursors, `src/games/live.ts`, the desktop companion and `src/screen`. Give each authorized client a snapshot with a monotonic revision, current public scene, revealed assets, pause state and clock. Send invalidation hints. Fetch missed changes by authorized cursor, then fall back to a snapshot for gaps. Keep hidden event sequence numbers private.
2. Model a group evidence board with revealed documents, named people, confirmed locations and player-authored hypotheses. Preserve the difference between confirmed facts and speculation. Allow linking, moving, undoing and moderating notes. Use item versions for competing edits and offer a list view for phones, keyboards and printing. Use separate private and shared source tables or explicit server projections.
3. Render only allowlisted player fields. The Keeper previews exactly what will be sent, selects a target and confirms. Never send the full R3 graph and hide nodes in CSS. Revocation prevents future fetches while warning that previously viewed content can be retained by recipients.

**Gate.** Two remote players edit the same hypothesis. One disconnects during a reveal, reconnects in another scene and recovers the latest board. Inspect API payloads, realtime events, downloaded assets, accessibility tree and print output for secrets.

## 4B · Maps, sound and hybrid control (week 3–5)

- Give `src/maps` a reveal layer backed by safe map exports. Generate cropped or redacted assets on a trusted boundary. Never ship all rooms under a visual mask. Let a Keeper reveal, point, annotate and reset. Separate temporary pointers from persisted reveal state. Provide textual room descriptions and a zoomable phone view.
- Extend the sound director with per-scene playlists, preloading, one-shot cues, fades and emergency silence. Audio begins after local opt-in. Include volume, local mute, captions and a low-bandwidth option. Use a server start time and measured clock offset for loops. Drop expired effects after reconnect. Offer a single speaker option for people in the same room.
- Synchronize pauses, optional countdowns and scene transitions across remote table, phone and ambient display. Keep the Keeper's reference preview independent. A private action cannot implicitly update the public scene.

**Gate.** Run a laptop, shared screen, remote desktop and muted phone with a throttled connection. Target scene agreement within two seconds on a healthy test connection. Verify that late joins hear the current loop, hear no old one-shots and keep their local mute setting.

## 4C · Download for tonight (week 5–7)

- Start with a printable fallback of briefing, party, clues and public handouts in separate files. Add an explicit per-device download of a pinned pack, selected assets, Keeper notes, current party snapshot and version. Check storage before download, verify completeness and show the last sync time. Allow a rehearsal with networking disabled.
- Use account-scoped private storage with expiration, sign-out cleanup and user-controlled deletion. Avoid caching pages with reusable tokens or third-party secrets. Review shared-device behavior before enabling private downloads. Allow offline Keeper scene changes, notes and manual dice with an ordered local operation log. Make unavailable capabilities clear. No disconnected multiplayer guarantee.
- Reconcile against the online base revision. Dedupe operation IDs. Offer compare, export and deliberate conflict resolution when the same state changed elsewhere. Never silently replay an invitation, publish evidence or apply damage twice. Preserve local work until server acknowledgement.

**Gate.** Disable the network before opening the game, reload, record a roll and a note, edit online on another device and reconnect. Verify conflict recovery, quota exhaustion, a removed asset, account switch isolation and successful cleanup.

## 4D · Discord bridge (week 7–9, independent of offline)

Start with copyable lobby invitations and a message preview for the group's existing call. Add an optional server-side connector only after demand is validated. Bind an authorized channel, test delivery with a harmless preview, support disconnect and obtain explicit choices for reminders, public dice and approved recaps. Post only player-safe payloads, never private seat grants, hidden checks or raw journal entries. Use a deduplicated delivery queue, bounded retries, rate handling, redacted logs and per-channel opt-out. Revalidate permission at send time. A connector outage cannot block the game.

**Pilot and fallback.** Switch a session from in-person to remote at a checkpoint. Include a participant without Discord and one without sound. Aim for all participants to recover the same visible facts after a reconnect with zero hidden facts delivered. Disable connector delivery, synchronized audio and offline writes separately. Preserve web invitations, local exports and standard screen controls.
