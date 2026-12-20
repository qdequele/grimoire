# 1 · My first game

[All releases](README.md) · [Next, Around the table](02-around-the-table.md)

**Outcome.** A first-time Keeper can describe the central secret, start a scene with suitable investigators, and recover when the group misses a clue. A returning Keeper can skip every tutorial. The first release ends when the group can actually play using the existing game screen and companion.

## Release record

The checked items below describe built functionality. The [observed pilot](01-pilot.md), deployment and release decision remain open. No user behavior has been measured. No telemetry was added.

| Surface | Implementation | What remains to validate with a group |
| --- | --- | --- |
| Home → My first game | `/first-game` ranks the curated library. `/first-game?story=<id>` accepts a single accessible story. | Whether the questions and warnings help a new Keeper choose quickly. |
| Case file | `/prepare/<id>` reads an owner-only draft. Guided, Standard and Expert defaults follow experience. The original eight stories have short editorial introductions. Private packs use their own content. | Whether the reading depths and opening advice are enough to run the case. |
| Party → rehearsal | One to twelve seats, an editable suggestion and a standalone fictional station scene. Only a confirmed launch writes real investigators. | Whether the proposed party and exercise prepare a first-time Keeper for improvisation. |
| In play | Use Guide in the game toolbar or Cmd/Ctrl+K, including from the embedded game. Previews never reveal content, advance play or publish audio. Mode changes in the guide apply to the current play view. | Whether people can find situational help while still talking to the group. |

## Try it locally

1. From the repository root, install the locked dependencies with `pnpm install --frozen-lockfile`. Start Docker and run `supabase start`. A fresh local project loads the original cases from the seed. For an existing local project, check the target stack and pending migrations, then apply them with `supabase migration up` using the project's CLI version 3.5.0. Keep the existing data.
2. Check that `.env.local` points to that local instance. Match `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the local API URL and anonymous key from `supabase status`. Use [the environment example](../../.env.example) for a new file. Keep service credentials out of the browser.
3. Start `pnpm dev`, sign in and open **My first game** or **Ma première partie**. Returning Keepers can open `/first-game` directly. No AI provider is needed for this path.
4. Save a private note, return home and resume. Rehearse a failed check, start the real game and open **Guide**. In a separate signed-out browser use the player link from the table dialog. Check that the player cannot see the note. Run the longer [pilot](01-pilot.md) on staging.

## Work packages

- [x] **1A · Find a story.** Add an optional signed-in home entry and a preparation action on an individual story, including private imports. Ask for player count excluding the Keeper, time available, experience, in-person/online/hybrid venue and preferred horror tone. Rank playable library stories in the interface language. Explain fit, expose duration, content warnings and alternatives before showing secrets. If nothing fits exactly, state the compromise and let the Keeper choose. Never infer that missing warnings mean the material is safe. Use venue to tailor setup instructions and experience to set the initial help level. Preserve the existing direct launch.
- [x] **1B · Save a private case file.** Add one editable preparation per owner and story before launch. Store only settings, selected party references, progress and private annotations. Resume from home. Version writes so stale tabs cannot overwrite a newer draft. Show saving, retry and conflict recovery. A story may change between visits. Resolve current IDs, flag stale choices and never rewrite the source pack. Keep previous preparations attached to their own games.
- [x] **1C · Assemble a party.** Suggest distinct ready-made investigators using requested skills and complementary occupations. Explain their strengths, allow replacements and reuse of owned characters. Reuse the pregen conversion and portrait pipeline. Only create records on confirmed launch. A single database transaction checks the draft version and ownership, inserts new characters, starts scene one and binds the game. A retry returns the same game ID. A bad seat must leave zero partial characters.
- [x] **1D · Read at three depths.** The five-minute view puts the truth, opening and essential clues first. The twenty-minute view adds investigation routes, alternatives, people, likely obstacles, documents and tips. The complete view uses the existing scenario reader with per-scene Keeper notes. Distinguish private material from text to read aloud. Keep a short checklist for table comfort, opening, clues, party and rehearsal. Missing fields in a user pack must lead to useful preparation prompts. These estimates guide reading depth and impose no timer.
- [x] **1E · Rehearse privately.** Put two fictional players in a short scene. Ask the Keeper to respond to a failed check, a disturbing discovery and an unexpected action. Show the implications, let the Keeper present evidence and try again. Use deterministic examples and the existing rules helpers. Restart and leave at will. Only an explicit completion changes preparation progress. Never open a live link, persist a roll, advance a scene or charge for narration.
- [x] **1F · Help at the table.** Add a discoverable Keeper control and Cmd/Ctrl+K inside the live game. Search scenes, clues, people, documents, items, sounds, rules, party and notes. Default to the current scene and show useful responses to a lost group, a missed clue, improvised action, pacing, a scare or a rules question. Guided shows coaching and a preview of the first possible check with its authored outcomes. Standard prioritizes reference. Expert opens directly on search. Keep help optional and private in every mode. Previewing a result must never advance a scene, start audio, change a character or reveal a handout.
- [ ] **1G · Field trial.** Follow the [facilitator script and scorecard](01-pilot.md) with a fresh group using each language and venue. Have someone bypass guidance and another person resume a draft on a different device. Ask the Keeper to explain the next clue after a failure. Record time to first scene and moments where anyone needed external help. Improve weak matches through original editorial content, particularly underserved party sizes.

## Implementation and order

1. Build 1A with pure ranking fixtures. Develop 1B and the 1C launch contract together. Use a new Supabase migration, regenerate both clients and isolate queries by signed-in owner. Keep preparations out of game state, companion and screen responses, story exports and public scenario routes.
2. Connect `src/home`, `src/stories` and `src/preparation` through the authenticated layout. Reuse `src/characters/pregens` and `src/tools/scenarios`. The reader, matching and rehearsal should work with no paid service. Complete 1C and 1D before the first usability run. Work on 1E independently of the database.
3. Attach 1F at the `src/play` host boundary and `src/games/GamePage.tsx`. Keep generated engine files intact. Exercise the embedded document as well as the host. A failed preparation lookup must leave the base game playable.
4. Migrate before exposing links. Deploy to a pilot environment with original packs. Keep direct story launches, old games and public routes under regression tests. On rollback remove preparation navigation and retain private rows for reactivation.

## Verification and release gate

| Layer | Acceptance examples |
| --- | --- |
| Pure functions | FR and EN duration ranges, multi-session stories, tied matches, partial metadata, zero scenes, no matching language, one and several seats, duplicate replacements, safe rendering and search with accents. |
| Database | An anonymous visitor and a second Keeper cannot read notes or use the launch operation. A foreign character, missing scene, stale revision, duplicate seat or invalid payload cannot cause a partial launch. Two concurrent requests create one game. |
| Browser | Home → recommendation → draft → edit and refresh → rehearse → launch → find a clue in the iframe → resume. Also exercise a private pack, a manual start, a phone-sized viewport, keyboard navigation, both languages, both themes and failed saves. |
| Table | Use the [shared pilot measures](README.md). A Keeper can get help in two actions, close it and resume play. A player joining the table sees no secret, annotations or rehearsal history. A failed roll never ends the investigation by accident. |

Measure selection → saved draft → first scene separately from rehearsal completion. A skipped rehearsal is a valid outcome. Investigate abandoned drafts before adding mandatory steps. R2 owns new player-facing permissions, the lobby and pacing clocks.

## Deployment checklist

- [x] Apply [the additive migration](../../supabase/migrations/20261220100000_keeper_preparations.sql) to an isolated local stack. Exercise the version trigger, owner policies, grants and `start_prepared_game` function. Regenerate the app and Edge Function copies of `database.types.ts` and compare them.
- [ ] Apply the migration incrementally to staging. Verify existing games still load before switching the client. No story conversion, new API credentials or backfill is needed.
- [ ] Deploy the updated home, story detail, preparation routes and game toolbar together on staging. Preserve access to the existing start path and older games.
- [ ] Smoke-test a new account, a returning account and two independent browser contexts on staging. Test a failed save and an interrupted launch. Confirm the new game opens exactly once. Discard a second draft and verify that the source story and investigator collection are unchanged.
- [ ] Run the pilot. Review how often a suggestion requires adapting player count or time. Evaluate whether the next editorial investment should be a French three-player case or more English choices.
- [ ] After a successful pilot, repeat the migration and app rollout through the production workflow. Verify new and returning accounts after release and review the first support reports for lost preparations, duplicate games or unexpected disclosures.

**Rollback.** Restore the previous client build. Existing games use the unchanged state format and work in that build. Leave the private drafts and database function in place for recovery. Never drop preparations as a routine rollback step.

## Automated checks

**Local verification on 20 December 2026.** A clean Supabase test stack with local providers passed 174 database and Edge Function checks. All 78 enabled Chromium tests passed, including seven preparation flows. The unit suite passed 596 checks and skipped one private legacy round trip. The optional legacy browser projects also require private fixtures absent from this checkout. Type checking and the production build passed, including 22 prerendered pages. Lint reported the same 37 warnings as the baseline. The existing bundle size warning remains. No staging, production or human pilot results are included.

The pure suites are [matching, reader and party tests](../../src/preparation/model.test.ts) and [guide tests](../../src/games/guide.test.ts). Owner checks and transactional retries live in [the RLS suite](../../supabase/tests/rls.test.ts). The [browser flow](../../e2e/preparation.spec.ts) covers the UI, actual launch and a separate player context. Run these once the local Supabase test stack and browser dependencies are available.

```sh
pnpm typecheck
pnpm lint
pnpm exec vitest run src/preparation src/games/guide.test.ts src/i18n/en.test.ts
pnpm test:db
pnpm e2e e2e/preparation.spec.ts
pnpm build
```

For the full [CI matrix](../../.github/workflows/deploy.yml), also run `pnpm test`, `pnpm test:import` and `pnpm e2e` with local providers. The CI job runs both sets of database tests together using `pnpm exec vitest run --config vitest.db.config.ts` and the local environment variables.
