---
name: video-acted-scenes
title: Act the story with the cast instead of writing it
description: Story beats in a short video (the hook, the illustrative story, the turn, the choice) are acted by the mosquito family cast on a drawn set, so the screen is a scene, not a text card. The sets, the cast, their poses and how to place and move them in scene JSON for video.render.
agents: [inky, ollie]
---
# Act the story, don't write it

Text cards feel like a slideshow. About half the scenes, every story beat, are acted: the screen shows the family living the moment and the only words are the captions.

## Scene fields
- `set`: `apartment-night` (small flat at night, cot, desk), `office-closed` (dissolved office, notice on the door), `saigon-street` (city at dusk, traffic), `hometown` (village, rice fields, house), `bus-station` (intercity coaches).
- `characters` (1–3):
  `{ "who": "dev" | "qa" | "baby" | "grandpa", "pose": "...", "x": 0–1, "toX"?: 0–1, "then"?: [{ "atSec": 2.5, "pose": "..." }], "facing"?: "left" | "right" }`
- Poses: `talking`, `worried`, `sad`, `hugging-baby`, `working-laptop`, `packing-suitcase`, `walking`, `celebrating`, `shocked`, `waving`; grandpa also `welcoming`; the baby `held`, `sleeping`, `giggling`, `reaching`.
- `dev` is the husband, `qa` the wife, `baby` their one-year-old, `grandpa` waits at home. They are an illustration: keep `label: "Câu chuyện minh họa"` on the first story scene, no names.

## Direction
- Spread people out: two characters at x 0.25 and 0.7; three at 0.15, 0.5, 0.85.
- Move: `toX` walks a character across the scene (arriving home, leaving); `then` changes the pose on the turn of the line (working, then shocked as the notice lands).
- Match pose to the caption's feeling: the bad news `shocked`, the night after `worried`/`sad`, the choice `packing-suitcase`, home `welcoming`.
- `shot: "close"` on the emotional beat. Do not put the narrator in an acted scene; Moozie hosts the data scenes.
- Alternate: acted scene, data scene (chart + Moozie), acted scene. Never two text-only scenes.

## Check
Every story beat acted on a set? Poses change and follow the line? People spread out, someone moves? Composite story labelled?
