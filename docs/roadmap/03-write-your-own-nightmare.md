# 3 · Write your own nightmare

[Previous, Around the table](02-around-the-table.md) · [All releases](README.md) · [Next, Wherever you play](04-wherever-you-play.md)

**Outcome.** A Keeper can enter an idea, write a nonlinear mystery, check whether it can be solved, rehearse and run it. A manuscript can remain entirely private. Core authoring can start once R1's preview works. Live discovery tracking uses R2 checkpoints.

## Release record

Use **Writing desk** to start a blank manuscript or open a private copy. Follow the [station walkthrough](02-05-delivery.md#one-story-across-four-releases) to rehearse a failure, try both endings, print a handout and launch a pinned version. The authoring pilot and editorial assessment remain open.

## 3A · One editable manuscript (week 1–3)

1. Add a private draft and immutable revision records for an owner. Capture source and rights provenance separately from editable content. Start from a blank outline, a copy of a permitted library story, an existing private import or the creator's output. Preserve provenance across copies and exports. Keep imports private by default and ineligible for community publication.
2. Build an editor under `src/stories` with an outline and focused forms for premise, hidden truth, opening hook, acts, scenes, cast, locations, danger, possible endings, checks, documents and sound. Reuse maps and pack storage. Give every entity a stable ID. A move changes order only. Warn and offer repair for references before deletion. Preserve unknown fields on round trips.
3. Autosave changes against a base revision. Offer undo/redo, save status, conflict comparison, a recoverable draft after failure and a published revision preview. Reuse R1's reader and rehearsal. Export a validated portable pack with media credits. Exclude preparation notes, invitations and game state.
4. Pin newly launched games to a revision and file manifest. Keep old saves readable. Offer an explicit migration preview for an existing game, listing removed scene IDs and requesting replacements. Clean unused uploads only when no draft, revision or active game references them.

**Gate.** Round-trip every original pack through the editor with no semantic loss. Edit two tabs, simulate an interrupted media upload, undo a move and restore an older draft. One running game stays pinned while the next sees the new version.

## 3B · Investigation graph and validation (week 3–5)

- Extend `spec/story.schema.json` and `spec/STORY_FORMAT.md` additively with revelations, clues, sources, prerequisites, alternative routes and endings. Build indexes from IDs. Older packs display their existing overview and knowledge as suggestions until the Keeper connects them. Keep a list editor for small screens and keyboard users alongside the visual graph.
- Each important conclusion lists how it can be learned, what can block it, a fallback and where it leads. Evaluate reachable conclusions from opening facts until no more can be reached. Report unreachable endings, cycles without entry, isolated clues, a single failed check blocking every path, missing assets and invalid IDs. Separate invalid data from narrative advice. Allow intentional dead ends with an explicit note. A warning links to its editor field and explains the path.
- Treat unrevealed, available, discovered and shared as distinct game states. Track discoveries per session without changing the manuscript. Feed available alternatives into R1's stuck menu. A reveal to a seat goes through R2's explicit audience action.
- Rebuild generated spec bundles and align import, creator, connector and player-safe projections. Keep compatibility tests for v1 packs, malformed links, parallel routes, optional scenes, nested prerequisites, deliberately misleading clues and circular evidence.

**Gate.** A deliberately broken mystery identifies the exact blocked conclusion. Add a backup witness and the warning clears. A Keeper can reach two endings in rehearsal. Players cannot fetch the graph or infer unrevealed nodes through counts or hidden elements.

## 3C · Personal stakes and props (week 5–7)

- Add reusable role hooks, relationships, motives, secrets and personal goals. Bind roles to the actual party at preparation time and flag unassigned essential roles. A secret may be previewed privately, printed separately or explicitly delivered through R2. Never insert it into a public character bio.
- Offer editable, accessible newspaper, letter, telegram and report templates. Separate private interpretation from visible text. Provide print layouts and mobile versions with text alternatives, preview and deliberate share. Attach a floor plan, mark a safe player view and verify references to scenes, map reveals and sounds.
- Rehearse as a Keeper and preview as each audience from a server-filtered payload. Test a one-person adaptation, a missing character, a reassigned role and a printed handout that contains no hidden metadata.

## 3D · Optional creative assistance (week 7–10, after 3B)

Let a Keeper ask for one missing fallback, a sharper motive, a revision of selected prose, a consistency check or a handout draft. Reuse `supabase/functions/create-story` and shared quotas. Show what text is being sent. Exclude private game notes and unrelated material. Require explicit permission before sending any imported excerpt. Validate structured responses, render a reviewable diff with accept/reject per change and keep the original version on timeout, stale writes or cancellation. Run deterministic checks again after acceptance. Cover provider failures and quota enforcement with a fake provider.

**Pilot and fallback.** Give five Keepers a premise. Aim for four to produce and rehearse a playable short case without touching JSON or requiring AI. Record time to validated preview and whether an independent Keeper can follow the clue routes. Disable generation or the graph separately, keep drafts exportable and retain immutable versions if the editor is rolled back.
