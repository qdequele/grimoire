> **Superseded on 23 December 2026.** The app was cut back: live sessions, the shared board and
> projection, Discord, offline notebooks, the community catalogue, polls and guided preparation were
> removed. These pages are kept for the record. See `CLAUDE.md` for what the app does now.

# A night of investigative horror

Grimoire helps a Keeper prepare and run an investigation with friends, around a table or across the world. The best test of the product is whether that group wants to play together again. Start with the person who volunteered to run their first Call of Cthulhu game. Keep experienced Keepers one click away from their library and in-progress games.

## Delivery sequence

Each release has a playable outcome. The work packages inside each plan are in dependency order unless marked independent. Estimates are rough engineering weeks for one full-time contributor familiar with this codebase, including automated tests and fixes. Allow extra calendar time for playtests, writing, review and any moderation operations. Re-estimate after each pilot.

| Release | What a group can do | First dependency | Indicative effort |
| --- | --- | --- | --- |
| [1 · My first game](01-my-first-game.md) | Choose a suitable story, rehearse and run a first scene with help | Existing stories, investigators and game host | 3–5 weeks |
| [2 · Around the table](02-around-the-table.md) | Join by phone in seconds, play privately and pick up after a break | A real game with a party and a Keeper | 5–8 weeks |
| [3 · Write your own nightmare](03-write-your-own-nightmare.md) | Write, check, rehearse and run an original mystery | Preparation reader and stable scene IDs. Editor work can overlap R2 | 6–10 weeks |
| [4 · Wherever you play](04-wherever-you-play.md) | Follow the same evidence, map and atmosphere online, in person or in a mixed group | R2 audience permissions and session events, R3 references and revisions | 6–9 weeks |
| [5 · The stories continue](05-the-stories-continue.md) | Return to a campaign and share original work responsibly | R2 checkpoints, R3 publishing snapshots and R4 revealed evidence | 6–10 weeks |

The [implementation record and rollout guide](02-05-delivery.md) covers the four releases after the first game. Each chapter below retains the original acceptance criteria. The local browser and database checks exercise the new flows alongside the existing companion, ambient display and remote table. Human pilots, provider enablement and public release decisions remain open.

## Product choices

- Focus on d100 investigative horror. Keep the vocabulary of Keepers, investigators, fragile sanity, clues and consequences. Defer other game systems, generic tactical grids, voice/video hosting and a native client.
- Let the Keeper decide what happens, when help appears and what players learn. A person can get through a full session without an AI account, an AI request or a Discord connection.
- Make the phone useful in short bursts. A player can put it down, use physical dice and still follow the investigation. Preserve a no-account route for someone accepting an invitation.
- Keep reusable story content, one Keeper's preparation, the live game, player-visible facts and campaign history separate. Preserve story IDs and use additive pack extensions. Templates and examples ship only with original or licensed material.
- Keep French and English interfaces complete. Preserve story language. Use readable typography, keyboard access, visible focus, touch targets, reduced motion and a quiet alternative to audio in both themes.

## One investigation to test across releases

The ticket from [The last train](../../src/preparation/Rehearsal.tsx) returns in an [editable mystery](../../src/writing/lastTrain.ts) with a locked ticket office, a witness, a signal box and a secret destination. Use fresh test accounts and keep practice state isolated. Each row describes the first working demonstration and what can follow it.

| Release | Demonstrate with the group | Keep for the next release | Can follow the first demo |
| --- | --- | --- | --- |
| 1 | A failed search draws attention. The Keeper still gets the ticket into the investigators’ hands, then starts the chosen case with a clean history. | The launched game ID, ordered investigator IDs, private case file and current scene. | Additional curated cases for groups with a poor match. |
| 2 | Two people scan a code. Only one sees the ticket. The other rolls physical dice. The Keeper records one result and resumes after a dropped connection. | Session and seat identifiers, authorized evidence, resolved action IDs and a checkpoint. | Opposed rolls and pacing suggestions. |
| 3 | Remove the ticket and find a blocked ending. Add testimony from the witness, rehearse the alternate route, then edit the manuscript while a game is running. | A pinned revision, stable clue and scene IDs, a media manifest and separate discovery state. | Generated suggestions and extra handout styles. |
| 4 | Share the platform number with the group. A friend on a call rejoins, sees the shared evidence and can point to the station map. The secret destination stays hidden. | A record of which facts were shared with the group and the versions they saw. | A Discord connector and offline writes. |
| 5 | End the evening. Approve a recap that mentions the platform. Resume with one changed investigator and one unresolved lead. The destination remains private. | Historical snapshots, approved recaps and explicit links across sessions. | Public submissions, reviews and automated reminders. |

If delivery slips, protect the working demonstration and its privacy and recovery tests first. The first demo is an internal milestone. Complete each release's remaining acceptance checks before broad rollout. The editorial, Discord and publication decisions have separate gates.

## How to decide whether to continue

Use an observed pilot before instrumenting broadly. Invite first-time and experienced Keepers, at least one French and one English group, small and large tables, and a group with unreliable mobile data. Measure from an agreed starting point, record failures and denominators, and repeat with different groups after fixes. The numbers below are proposed gates for iteration, not measured results.

| Question | Measurement and suggested target |
| --- | --- |
| Did the first session happen? | Of 5 first-time Keepers given a fresh account, 4 can select a story, understand the secret and open scene one unaided in 20 minutes. Ask for confidence on a 1–5 scale before and after. |
| Did the group play? | Count real games reaching a first shared action, then a checkpoint or explicit finish. Separately report abandoned setups and the share of created games that actually started. Exclude rehearsal, fixtures and demo sessions. |
| Did the group return? | Primary outcome is the share of groups finishing an initial session that start a second distinct session within 60 days. Count a second session in the same campaign. Count reconnects once. Report eligible cohorts only after 60 days. |
| Is the experience trustworthy? | Zero unintended disclosures, cross-account reads or unrecoverable saves in the scripted matrix. Any occurrence blocks widening that feature. Each release adds its own field test. |

Use manual observations until there is consent and a stable group identifier. Before R5, label repeat-Keeper counts as a proxy. Never infer groups by fingerprinting phones. If telemetry is enabled later, use an allowlist of event name, opaque opt-in cohort ID, release, mode, elapsed bucket and outcome. Deduplicate retries by operation ID. Exclude story text, searches, notes, player names, invitations, tokens, recordings and Discord IDs. Define retention and deletion before collection. No third-party analytics are required by this plan.

## Shared delivery contract

1. Ship backward-compatible database additions first. Give each new table row-level policies and add tests with a stranger, an anonymous client and a revoked link. Check RPCs independently of UI restrictions. Regenerate both TypeScript clients with `pnpm db:types`.
2. Build the smallest working path through storage, app and recovery. Keep private data out of public routes, snapshots, cache keys, analytics and messages. Prepare separate explicitly allowed player payloads on the server.
3. Exercise pure behavior with `pnpm test`, database contracts with `pnpm test:db` on an isolated local stack, and real screens with `pnpm e2e`. Run `pnpm typecheck`, `pnpm lint` and `pnpm build`. Include a clean database and upgrades of older stories and games. Use local fake providers in integration tests.
4. Pilot with opt-in entry points. Keep the established path usable during rollout. Record the observed failure, its effect on a real table and the next decision in the release document. Roll back by hiding entry points and stopping new writes before considering destructive schema work.
5. For each pilot include a player trying to read unrevealed data, a reconnect during an action and someone playing without a phone. Preserve a practical manual fallback. Get explicit confirmation before publishing anything outside a group.
