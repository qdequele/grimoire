# 2 · Around the table

[Previous, My first game](01-my-first-game.md) · [All releases](README.md) · [Next, Write your own nightmare](03-write-your-own-nightmare.md)

**Outcome.** Friends can sit down, claim their investigators, establish boundaries and play with short glances at their phones. A dropped connection never forces a restart. Start with a prepared or manually created game. The existing remote desktop table must keep working.

## Release record

Use **Session** from a running game. Device approval, paper seats, private deliveries, roll requests, pacing and checkpoints are implemented. A fresh evening keeps shared evidence and paper assignments. Returning phone users confirm their seats again. Measure actual join and reconnect times in the [table pilot](02-05-delivery.md#pilot-record).

## 2A · Lobby and audience permissions (week 1–2)

- Extend `src/games/TableLinksDialog.tsx`, `src/companion/PickPage.tsx` and the existing companion RPCs. Let the Keeper display a reusable lobby QR code, copy a text invitation for chat, approve seats, assign an investigator or mark a seat as paper-only. Show ready, connecting and disconnected states. The QR admits someone to the lobby. Claiming a private seat needs Keeper approval or a one-use invitation.
- Add a session with an active game reference and an explicit lifecycle. Bind seat grants to a session and character. Store only digests of opaque grants. Separate the ability to discover a lobby, read shared material, control an investigator and control the session. A shared table token that can choose any character cannot authorize private reads. Keep older links in shared-only mode until upgraded.
- Claim seats atomically. Use a short presence lease and refresh on reconnect. Show identity to the Keeper before replacing a device. Support revocation, rotation, handover and rejoining without creating an account. Leave a seat's history private until the Keeper explicitly hands it over.
- Preflight offers the scenario's warnings, a table agreement, a discreet pause request and sound check. Store only the operational pause state. Keep the reason, identity of the requester and sensitive boundaries off shared displays and logs.

**Gate.** Race two browsers for one seat. Exactly one claim succeeds. The other sees a clear recovery action. A copied lobby URL and a revoked device cannot retrieve a private message, signed image or future event. An old group can continue using today's shared companion.

## 2B · Rolls as requests (week 2–4, after 2A)

1. Define an audience-aware request with operation ID, session, actor, targets, check type, skill, difficulty, modifiers, visibility and expiry. Responses transition from pending to resolved, declined, cancelled or expired. Use a unique response key per request and seat. Queue pending checks on the companion and show who still needs to act.
2. Share validation and resolution with `src/engine` and `src/games/rolls.ts`. Start with one investigator, then a group, an opposed pair and Keeper-only checks. Offer a phone roll or manual physical result. Support bonus and penalty dice, luck and pushing where eligible. Show potential costs before irreversible actions. Keep a reason and link to the original result for a Keeper correction.
3. Apply SAN, damage, luck and other effects in the same server transaction as resolution. Check latest point versions so concurrent companion and Keeper edits cannot undo each other. Split secret outcomes from player-safe notifications. Broadcast an invalidation hint and fetch authorized views. Hide targets, values and even the existence of secret checks from other seats.

**Gate.** Run each check in both directions. Simulate a lost acknowledgement, duplicate resolution, leave/rejoin during a pending group roll, simultaneous point edits and cancellation during an opposed check. A cost is applied once and the journal explains the outcome.

## 2C · Evidence and quiet phones (week 4–6, can overlap 2B)

- Extend the existing game documents and roll history with explicit audiences. Add a private inbox for whispers, hallucinations and handouts, a group share preview, an audience confirmation and read status. Sign files for the recipient on demand with a short lifetime. Keep private details out of notification text and public feeds.
- Bring shared evidence and permitted roll history to mobile alongside the current sheet, dice, items and notebook. Offer a low-distraction view with just current request, points, new evidence and pause. Handle large text, narrow screens and limited motion. Support a Keeper-controlled paper fallback.
- Reconcile on foreground, network recovery and tab wake using a per-session cursor and an authoritative snapshot. Mark stale data clearly. Do not retry expired or destructive actions silently.

**Gate.** At a three-person table send one card to everyone, a second to one player and a third to nobody. Inspect rendered views, direct RPC responses and realtime traffic on all clients. Reconnect a sleeping phone. Each authorized card appears once, with the same history on phone and desktop.

## 2D · Pacing and checkpoints (week 6–8)

- Introduce open, pause, resume, end session and finish investigation as distinct actions. Snapshot current scene, active seats, points versions, outstanding requests, evidence references, elapsed active time and Keeper notes by ID. Use a revision check and show a summary before closing. A finished game retains its history.
- Give the Keeper a private running time against the 1A budget, optional scene beats and gentle suggestions to bring a clue forward or find a stopping point. Time stops while paused. Never reveal material automatically.
- Resume into a lobby with previously assigned seats, valid grants and a concise last-scene reminder. This lifecycle and event cursor become R4 synchronization and R5 recap inputs.

**Pilot and fallback.** Test two phones, a paper seat, a laptop and the remote table together. Target 90% of invited players ready within 90 seconds of scanning and a recovered connection within 10 seconds of network return in the pilot environment. Record only timing and outcomes. Disable new requests per session if necessary. Preserve resolved effects, hide private data and leave manual play usable.
