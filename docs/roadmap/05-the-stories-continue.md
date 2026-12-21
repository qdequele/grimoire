# 5 · The stories continue

[Previous, Wherever you play](04-wherever-you-play.md) · [All releases](README.md)

**Outcome.** A group can finish tonight, remember what it learned, bring changed investigators back next week and find a trustworthy next mystery. Campaign continuity and community publication are independently releasable. Launch the private experience first.

## Release record

Use **Campaigns and sessions** to review evenings, approve a group recap, carry a party forward and schedule another game. Community submissions are [separately gated](02-05-delivery.md#community-publication). The initial public format accepts original text only. Moderation staffing and the 60-day return study remain open.

## 5A · End an evening (week 1–2)

- Extend R2 checkpoints with a signed-in Keeper review. End session preserves the investigation. Finish investigation closes it and offers a new story or a campaign continuation. Show outstanding requests, unresolved leads, changed investigators and unfinished scenes. Confirm explicitly and make repeated submissions idempotent.
- Build two separate recap drafts. The Keeper version may include private notes and undiscovered threads. The group version is composed exclusively from R4 shared facts, approved public actions and player-authored contributions allowed for that audience. Exclude one-person reveals and private messages by default. Editing the private text never updates the public draft.
- Offer an editable deterministic timeline before optional generation. Preview as recipient, approve an immutable version and send only via an explicitly selected destination. A queued send must reference that exact version. Expire shared links and allow revocation. Keep a plain text fallback.

**Gate.** Seed a unique secret in every private source. Verify that none appears in player recaps, summaries sent to optional providers for the public draft, exports, link previews, logs or Discord payloads. Test duplicate close, an interrupted save and a resumed session.

## 5B · Living campaign (week 2–5)

1. Introduce owner-scoped groups, campaigns, participants, ordered game and session references, world entities and unresolved threads with explicit visibility. Do not silently link old games by character name. Offer opt-in attachment with a preview of the relevant history.
2. Propose skill development, lasting wounds, recovery, sanity changes, possessions, bonds, retirements and replacements from the session record. Reuse `src/games/progress.ts` and existing character persistence. Show before/after and conflicts with a more recent sheet. Apply approved changes once with compensating correction records. Preserve the historical snapshot of retired characters.
3. Let a Keeper carry forward people, places, consequences, open questions and clocks into R1 preparation or R3 writing. Keep the campaign overlay separate from source stories. The next session opens on shared recap, updated party and selected leads. A returning investigator can be used in a standalone game with a deliberate copy.
4. Add scheduling with timezone-aware proposals, availability and an agreed time. Start with copyable invitations and a calendar file. Offer opt-in reminders through the R4 delivery queue. Changes, cancellation, consent withdrawal and duplicate jobs must be handled.

**Gate.** Finish a two-evening investigation. Start another with one replacement investigator and one continuing injury. Inspect both historical character versions, private and public thread visibility, a corrected upgrade, a participant leaving, and a meeting across a daylight-saving transition.

## 5C · Responsible publication (week 5–8, separate launch gate)

- Only allow original, rights-cleared work. Require provenance from R3, author attestation, asset credits, language, warnings, licensing choice and a preview. Reject private imports, purchased material, unverifiable copies and private player data server-side. Do not infer publication rights from a successful import or an AI rewrite.
- Validate a pinned, sanitized pack and scan referenced assets. Require moderation states for draft, submitted, changes requested, approved, published, withdrawn and removed. Record decisions and provide reporting, appeal, takedown and emergency unlisting. Assign an actual moderator and agree a response policy before opening submissions.
- Publish a separate immutable distribution copy. Do not expose private author drafts, campaign data, imported pages or preparation files. Decide retention and access for withdrawn content before launch. New versions require fresh checks and cannot silently rewrite a running game.

**Gate.** Attempt submission via direct RPC, copied imports, changed tags, embedded private URLs, a withdrawn revision and an uncredited asset. A moderator can hide a listing without corrupting unrelated games. Keep community publication disabled if moderation is unstaffed.

## 5D · Find the next investigation (week 8–10)

Extend R1 matching with language, players, duration, experience, tone, accessibility, warnings, era and previously played filters. Show reasons for each recommendation. Offer reviews only after verified participation in a played revision, one review per eligible participant and revision, with spoiler controls, reporting and moderation. Protect anonymous players' identities. Keep editorial recommendations for new stories and avoid ranking by review count alone.

**Pilot and fallback.** Validate two consecutive sessions end-to-end before expanding the catalog. Measure the [60-day return rate](README.md), recap approval, continuation with an existing group and time to pick a second story. Separate repeat campaigns from unrelated one-shots. If publication or reviews stall, keep the curated library and private campaigns available. Preserve history and export on rollback.
