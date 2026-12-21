---
name: news-video-script
title: News explainer video script (45–60 s, vertical)
description: Turn one checked news story (AI, economy, business) into a 45–60 second vertical video script as scene JSON for video.render: hook in 2 seconds, one idea per scene, real numbers with sources, captions of 8 words or less, sources on the last scene.
agents: [inky, scout]
---
# News explainer video script

A 9:16 explainer watched with the sound off in the feed. `video.render` turns your scene JSON into an MP4 in the brand's colours and sends it to the owner's Inbox. It never publishes.

## Facts first
- Search before you state a date, number, name or "today". Never write a fact from memory.
- Every number on screen is in a source in `sources` (name + exact URL) and has `credit` ("VnExpress, 11/2024"). No source, no number: cut the scene.
- Prefer primary sources; two for anything surprising. `quote` scenes are exact words with `author`. No financial advice.
- **If the sources contradict the ask** (the owner says "rose", the data says "fell"), do not render. Ask the owner in the Inbox, with the real numbers and their sources, whether to make the video on the true story.

## Shape (6–9 scenes, 45–60 s)
1. `headline`: the hook in under 10 words, a surprising number or question, within 2 s. Never the brand first.
2. `stat` (`number`, `unit`, `prefix`, `decimals`): the number behind the story.
3. `bullets`: what happened, 2–4 bullets under 8 words.
4. `stat` or `quote`: the second proof.
5. `bullets`: why it matters to the viewer.
6. `source` (added from `sources` if left out).
Too long? Cut ideas, don't speed up. Pay off the hook before the last 10 s.

## Writing
- `text` is an on-screen title of at most 8 words (a stat's at most 6). The spoken sentence goes in `caption`; never copy one into the other.
- `unit` is short: "%", " nghìn", " triệu". `number` is a plain number (65000, not "65.000").
- Short spoken sentences, in the page's `language` ("vi" or "en"). At most 150 spoken words in total.
- Each scene ends on a small open question; link scenes with "nhưng" / "vì vậy", never "rồi thì".
- A made-up or composite story carries `label: "Câu chuyện minh họa"`, with no names and no quotes.
- End with `question`: a real question for the comments, never "comment YES" or "tag a friend".
- `image` only from `media.generate`, never news photos.

## Show, don't write
Every scene except the hook and the close has a `chart` or a `narrator`. Chart kinds (vary the kind):
- `compare-bars` {a:{label,value}, b, unit}: before/after
- `percent` {value}; `people` {value, percent:true, label}: "7 in 10" as people
- `line` {points:[{label,value}] 2–6, unit}: a trend over years
- `migration` {from, to, unit, fromTag, toTag}: people moving
- `gauge` {need, have, unit}: cost vs income
- `split` {total:{label,value}, parts:[{label,value}] 1–3, unit}: where a salary goes
- `scale` {left, right}: a choice
- `narrator`: `{ "pose": "talking" | "pointing" | "thinking" | "shocked" | "shrug", "side": "left" | "right" }`: the mascot Moozie, on the hook, a twist and the close.
Chart numbers are the scene's sourced numbers.

Story beats are acted by the cast on a set (`set`, `characters`): see video-acted-scenes.

Optional: `camera` (push | pull | handheld | still), `emphasis` (1–2 key words), `twist: true` on one or two turns.

## Self-check, then call
Hook under 12 words and paid off? Every number credited and in `sources`? Text ≤ 8 words, chart or narrator on each scene? ≤ 150 spoken words, 45–60 s, `question` set?

`video.render` with `{ script: { title, language, question, sources: [{ name, url }], scenes: [...] }, caption }`. `caption` is the post text: 1–3 short lines, the source name, 3–5 hashtags.

Example scene: `{ "type": "stat", "number": 65, "unit": " nghìn", "text": "người đến năm 2023", "credit": "VnExpress, 11/2024", "chart": { "kind": "migration", "from": 180, "to": 65, "unit": "nghìn" } }`
