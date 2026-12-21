# From the first ticket to the next campaign

[Roadmap](README.md) · [2 · At the table](02-around-the-table.md) · [3 · Writing](03-write-your-own-nightmare.md) · [4 · Remote play](04-wherever-you-play.md) · [5 · Campaigns](05-the-stories-continue.md)

The four releases share a single story and game model. Use the existing library, imports, character wizard, game toolbar and companion as before. Start a **Session** to opt into device approval and private deliveries. Each section below can be tried locally. Production deployment, the staffed catalog, live Discord delivery and the group pilots are separate decisions.

## One story across four releases

Use a fresh Keeper account, two separate browser profiles for players and a fourth window for the shared display. For an in-person trial, choose an HTTPS address the phones can reach. A QR code containing `localhost` points a phone at itself.

1. In **Writing desk → Open my own copy**, open *The last train*. In **Clue paths**, follow the arrows to both endings. Choose **Try a route** and simulate a failed search. Discover what the witness offers instead. Select a clue to edit it or use the list. Drafts autosave, and the check list links back to the affected entries.
2. In **Read and rehearse**, preview the ticket first for the table and then choose a personal role for one player. Print only the selected handout. In **Prepare a version**, choose **Create playable version**, confirm and prepare that story. Assign a role privately and launch the game. Keep this window open while editing a second version in another tab. The running game keeps its version and files.
3. On the game toolbar open **Session → Open lobby**. Check the warnings and the public agreement before displaying the code. Agree on a spoken pause signal too. Invite the two players. Verify their names before accepting each device. Assign another investigator to paper. A phone can opt into sound, mark itself ready and call a pause without giving a reason. The Keeper resumes.
4. Send the ticket to one approved investigator through **Messages**. Check the recipient and player text, then send. Ask the other investigator to roll. Enter a physical result or roll on the phone. Check that the first phone sees no private request and that the second sees no ticket. If needed, suspend requests and continue with physical dice. The suspension cancels pending requests and keeps completed effects.
5. Under **Board**, add a place for Platform Seven and link a hypothesis to it. Under **Display**, create a display link and share only that window with a call. Preview and confirm the public scene. Under **Maps**, choose the ticket office in **Map source**. You can also prepare a different crop from **People and places** at the writing desk, or select a room on this device. Give it a public name and a text description, then inspect the crop before showing it. Put one phone offline during the reveal, reconnect it and compare the board and room with the display. On a laptop, choose **Keep the board alongside** to keep both the sheet and the shared map visible. Point at a revealed tile from that seat and watch the marker disappear. Start a loop with captions. Test mute, pause and the single-speaker setting.
6. In **Wrap up**, check the seat and point changes, unresolved requests, clues and scenes. Write a private reminder about the destination. End the evening to continue the same investigation another day. Finish the investigation only when the story is over.
7. Choose **Review session**. Read both drafts. The Keeper should see the private reminder and ticket. Check that neither appears in the group text. Edit the group recap, preview and approve it. Choose a destination explicitly. For a temporary link, choose a lifetime of 1–30 days. Open the link as a guest, revoke it and check again. A later edit requires a new approval.
8. In **Progress**, review a wound, recovery or a skill change. Compare the current sheet with the checkpoint, confirm and check history. Corrections need a reason and a matching current sheet. In **Campaigns and sessions**, attach the game deliberately. Add members and select the threads and approved recap to carry forward. Schedule the next game, answer as a guest, choose a time and download the calendar entry.

## What carries forward

| Action | What changes | Boundary to verify |
| --- | --- | --- |
| Rotate an invitation | The lobby gets a new address. Share it again with approved devices too. | The same browser may reclaim its existing device grant. A replacement needs a new seat and sees no prior private correspondence. |
| End a session | The game remains open. Paper assignments, shared evidence and the board can carry forward. | Phones must confirm again for the next evening. The server clears the private notebook on closure or revocation. A player with the tab still open at closure can copy that text until reload. A former phone receives an end receipt with no later game data. |
| Finish an investigation | The history stays available for review and campaign attachment. | A finished game cannot reopen a session. Choose the next case separately. |
| Publish a playable version | The private library receives a new snapshot. | Running games keep their pinned content. **Download for tonight → Switch edition** previews removed scene IDs and requires replacement choices. Close other game windows before switching. |
| Share a handout | The selected text, layout and optional image go to the chosen audience. | Only a recipient can fetch the image through the session route. Withdrawing access stops future fetches. A recipient can retain a copy they already saw. |
| Share a recap | The link, table delivery or channel message uses a single approved version. | Revoking the web link cannot erase a copied text, a delivered post or a printout. |

The old shared companion and ambient screen remain separate. Existing links keep their original capabilities until revoked. Never use a shared device or the Keeper window to demonstrate a player's private view. Project only the display link. Remote voice and video stay in the group's own call.

## Before going offline

From a game, open **Download for tonight**. Print the briefing, investigator sheets and player announcements separately. For a local copy, use a personal device with IndexedDB, Web Crypto and service workers. Choose the images you need and a passphrase you can remember. Wait for verification and open the offline reader once. Turn off networking and reload it before leaving.

The offline reader stores the chosen pack and an ordered log of scene changes, notes and physical rolls. It cannot deliver messages, apply automated costs or coordinate a disconnected multiplayer table. The worker caches only the four fixed shell files under `/field/`. Private data is encrypted locally. The passphrase is never stored, so losing it makes the copy unreadable.

On reconnection, compare the online game with the log, export a copy if needed and explicitly select whether to adopt the last offline scene. The server checks the reviewed version and deduplicates events. Review again after a concurrent edit. Keep the local copy until the import is acknowledged. Delete it after reconciliation. Signing out or changing accounts requests deletion, including any unsynced work. A copy expires after seven days.

## Optional Discord delivery

A Keeper can copy an invitation into a call without setting up a connector. Leave the bridge off until a group asks to use it. It has separate site, server, channel and message controls.

1. For a participating deployment, configure `APP_URL` with the site's HTTPS origin. Set `DISCORD_BRIDGE_KEY` to a fresh random 32-byte value encoded as 64 hexadecimal characters in Edge Function secrets. Set `DISCORD_BRIDGE_ENABLED=true` there and build the site with `VITE_DISCORD_BRIDGE_ENABLED=true`. Keep the key and webhook out of Vite, URLs in logs and client storage. Leave `DISCORD_BRIDGE_LOCAL_TEST` unset outside the disposable test environment.
2. With the channel owner's permission, use an incoming webhook for one game. Check the channel ID, inspect the harmless test and confirm it. Binding by itself sends no message. After the test succeeds, opt into each allowed category. Confirm the exact preview for each invitation, shared dice result, approved recap or meeting reminder. Always check the audience of a recap before approval.
3. For a scheduled reminder, confirm the meeting, allow reminders on the meeting and the channel, and confirm the message. It becomes due an hour before the meeting or immediately if closer. The Keeper can process due work from the panel. A deployment that needs unattended delivery must arrange a trusted worker to POST `{"action":"drain"}` to `/functions/v1/discord-bridge` with service authorization. Each call processes at most one due job. No background job is provisioned by this branch.
4. To stop delivery, remove the permission, cancel a waiting item or disconnect the channel. To pause the service, disable the server switch first. Clear unwanted queued work before re-enabling it. Disconnect existing bindings before rotating the encryption key. Revoking the webhook at Discord is an additional option.

The server checks the source, binding and permission again before posting. The queue deduplicates messages and caps attempts at four. Rate limits defer work. After an ambiguous send, check the channel before taking any action. Delivery failures leave the game playable. For provider behavior see Discord's [webhook resource](https://docs.discord.com/developers/resources/webhook), [allowed mentions](https://docs.discord.com/developers/resources/message#allowed-mentions-object) and [rate limits](https://docs.discord.com/developers/topics/rate-limits).

## Community publication

Private play, campaign history and the curated library work with submissions closed. The new catalog starts closed on every fresh install. An existing administrator must accept responsibility and record a response policy in the moderation panel. An inactive moderator or a missing appointment closes the public catalog. Agree on coverage for reports, removal requests and appeals before launch.

- **Author** — Start with an original blank manuscript and freeze a playable edition. Supply the language, duration, player range, era, warnings, credit, license, tone, experience level and accessibility information. Review the exact distribution copy and confirm rights. The editable station example, imported packs, community copies and their descendants remain private. Editing a credit, rewriting a paragraph or exporting and importing again does not grant publication rights.
- **Reviewer** — Check the submitted copy, warnings, references, rights and free text for personal information. A different administrator must approve an administrator's own work. Request corrections, remove a listing or approve it with a recorded reason. Approval still requires the author's separate publication step. A revised edition starts a new review.
- **Player** — An approved, ready participant can review a published revision from the same device after closing a session played from that revision. One review per participant and revision can be updated or withdrawn. Reviews go through moderation and spoiler controls. A guest without a matching seat cannot post a review.
- **Operator** — Handle reports, appeals and rights requests from the moderation queue. Remove a single work to stop new copies or close the catalog in the moderation panel. Check a fresh reader session after removal. Keep decisions and prior game snapshots intact. Existing copies, exports and running games can outlive withdrawal.

The first distribution format is text only. It rejects files, room crops, import markers, unknown properties and unsupported references. The database validates the frozen edition independently of the editor. Mechanical checks cannot establish authorship or recognize every personal detail in free prose. Keep media submissions closed pending a separate rights and asset review process.

## Local verification and rollback

Use a disposable Supabase project on loopback with Docker, the CLI and the repository's Node and pnpm versions. Use synthetic accounts. The catalog exercise temporarily changes moderation settings and the Discord server accepts only the local test fixture. Avoid production credentials, a persistent development database and real webhooks. The [check job](../../.github/workflows/deploy.yml) provisions the same services on a clean runner.

1. Run `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium`. Check the generated catalog format with `node scripts/gen-community-schema.mjs --check`. Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. The private legacy fixtures are optional.
2. On the clean project run `supabase start -x studio,logflare,vector,edge-runtime` and serve Edge Functions with `supabase functions serve --env-file supabase/tests/functions.env` in a separate terminal. Keep fake providers local. If ports have been remapped, use the matching API origin in the test environment. Run `pnpm db:types` against the local instance and compare both generated clients with the branch.
3. From local `supabase status -o env`, export the API URL and anon key as `SUPABASE_URL` and `SUPABASE_ANON_KEY` and their `VITE_` counterparts. Export the service role key as `SUPABASE_SERVICE_ROLE_KEY` to the test process only. See the check job for the shell commands. Run `pnpm exec vitest run --config vitest.db.config.ts` to exercise SQL and Edge Functions together. The focused scripts are `pnpm test:db` and `pnpm test:import`.
4. Once database tests finish, run the browser checks. Both opt-in fixtures require the isolated local stack.

```sh
VITE_DISCORD_BRIDGE_ENABLED=true GRIMOIRE_LOCAL_BRIDGE_E2E=1 GRIMOIRE_LOCAL_CATALOG_E2E=1 pnpm e2e --workers=2
```

Deploy migrations in order, then Edge Functions, then the site. Keep the existing companion and game routes available. In a rollback, close submissions and stop external delivery first. Preserve private versions, issued corrections, history and unsynced logs. Revert the affected UI entry points and restrict new writes before considering any destructive schema change.

| Control | Effect |
| --- | --- |
| Session request switch | Cancels pending requests and leaves manual play and previous results available. |
| `VITE_CLUE_MAP=false` | Hides the diagram. The list editor and route checks remain usable. |
| `VITE_WRITING_ASSIST_ENABLED=false` and `WRITING_ASSIST_ENABLED=false` | Hides suggestions and disables the provider route. When enabled, the server needs `ANTHROPIC_API_KEY` and uses the existing story-ideas quota, `STORY_IDEAS_MONTHLY_LIMIT`. Only a selected passage is sent after consent. |
| `VITE_TABLE_AUDIO=false` | Hides synchronized playback controls. Captions and the standard display remain usable. |
| `VITE_OFFLINE_WRITES=false` | Prevents new offline downloads. Existing copies still need reconciliation, explicit deletion or expiry. |
| `DISCORD_BRIDGE_ENABLED=false` and `VITE_DISCORD_BRIDGE_ENABLED=false` | Stops delivery and hides the channel panel. Copyable invitations continue to work. |
| Close submissions in moderation | Stops catalog distribution. Private play and the curated library remain available. |

### Local results on 21 December 2026

- The full run passed 621 frontend tests, 209 database and Edge Function checks, and 93 Chromium scenarios. The private legacy dump was unavailable for one optional round-trip check. TypeScript, lint, all three new Deno entry points and the production build passed. Lint still reported 37 warnings in existing code.
- A clean install reproduced both database clients. An upgrade from Release 1 preserved the fixture rows for stories, games, investigators, preparations, live points and table links, along with the original companion response. The existing game then opened a session and received a seat request.
- All 37 tables in the private schema had row-level security enabled. Neither client role had direct access to private tables or internal functions. The delivery queue and image lookup were accessible only to the server role among the three application roles.
- The local walkthrough used separate Chromium contexts and synthetic accounts, including a 320-pixel phone and the offline reader. A second build with the optional features disabled retained the editable list, rehearsal, game launch, web invitations, projection and printing. Provider checks used local doubles.

## Pilot record

No group outcomes have been recorded for these releases. Use consenting groups in French and English. Record the date, release, mode, start and stop times, eligible count, success count, failure and next decision. Keep private content, real names, device identifiers, invitation codes and chat IDs out of the report. An unintended disclosure or lost save blocks wider rollout.

| Trial | What to observe | Status |
| --- | --- | --- |
| Around the table | Two phones, a paper seat, laptop and remote participant. Target 90% ready within 90 seconds of scanning and recovery within 10 seconds of reconnection. | Awaiting groups |
| Writing | Give five Keepers a premise. Aim for four to validate and rehearse a case without JSON or generation. Ask someone else to follow both routes. | Awaiting groups |
| Hybrid session | Move from the physical table to a call at a checkpoint. Include a muted phone and a participant without Discord. Target two-second scene agreement on a healthy link and identical visible evidence after a drop. | Awaiting groups |
| Continuity | Play two evenings, change a character, approve a recap, plan the next case and use a replacement investigator. Track time to choose and the [60-day return measure](README.md#how-to-decide-whether-to-continue) separately for returning campaigns and unrelated one-shots. | Awaiting groups |
