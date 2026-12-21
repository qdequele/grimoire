# Grimoire

A keeper's companion for d100 investigation and horror tabletop games: the story on one screen, scene by scene, with clickable rolls, investigators, combat, sounds and a session log.

> Grimoire is an independent fan project. It ships no copyrighted scenario content: you bring your own stories, written by you or imported from books you own.

## What's in this repo (so far)

| Path | What it is |
|---|---|
| [`spec/STORY_FORMAT.md`](spec/STORY_FORMAT.md) | The story pack format, explained. |
| [`spec/story.schema.json`](spec/story.schema.json) | JSON Schema (draft 2020-12) for `story.json`. |
| [`spec/sounds.json`](spec/sounds.json) | The shared sound library: ids, localized names, tags. |
| [`stories/the-silent-light/`](stories/the-silent-light/story.json) | An original sample story (CC-BY-4.0). |

## Run a game

On the signed-in home screen, choose **Writing desk → Open my own copy** for
*The last train*, a short original mystery. Try the clue paths, make a
playable version and prepare the game. Use **Session** on the game toolbar
to approve phones, give someone a paper seat or share a separate display.
After the session, review what the group can read and use **Campaigns and
sessions** to plan the next evening.

See the [walkthrough and rollout guide](docs/roadmap/02-05-delivery.md)
for offline play, Discord setup, community moderation and local verification.

## Roadmap

The [five-release implementation plan](docs/roadmap/README.md) starts with
[preparing and running a first game](docs/roadmap/01-my-first-game.md), then
covers table play, writing investigations, remote play and campaign continuity.

## Validate a story

```sh
npx ajv-cli validate -s spec/story.schema.json -d stories/the-silent-light/story.json --spec=draft2020
```

## License

Code: MIT (to confirm). Sample story: CC-BY-4.0. Sounds: CC0 and CC BY recordings; credits will ship with the audio files.
