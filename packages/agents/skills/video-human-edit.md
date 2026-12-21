---
name: video-human-edit
title: Make a short video feel edited by a person, not generated
description: Editing rules from Chinese short-video and short-drama practice (Douyin, Bilibili, 短剧) so a 45–60 s explainer does not look AI-made: a visual on every shot, narrator poses that follow the feeling of the line, varied shot length, soft fades on emotion and hard cuts on conflict, one object carried across scenes, and banned stock openings and endings. Use with news-video-script and short-video-story.
agents: [inky, ollie]
---
# Edited by a person, not generated

The AI look comes from sameness: every scene the same length, same layout, same move, text cards read aloud. Vary on purpose.

## Every shot shows something
- No scene is only text. Each one has a `chart`, the `narrator`, the cast on a `set`, or an `image`, including the hook.
- On-screen `text` never repeats the spoken `caption`. The picture carries the meaning; the words point at it.
- Carry one object across beats: the same chart kind grows or changes over two scenes (65 nghìn, then 180 nghìn) instead of a new card every line.

## The narrator acts the line
Pick the pose from the feeling of what is said, and never the same pose twice in a row:
- story, loss, worry: `sad`; a number that hurts: `shocked`; a chart: `pointing`
- a question to the viewer: `thinking`; both sides: `shrug`; the close: `waving`
Put the narrator on the side away from the chart.

## Rhythm like a short drama (短剧)
- Conflict and numbers: short scenes, 2–4 s, hard cuts.
- Emotion (the story, the stakes): longer, 4–6 s, closer shot (`shot: "close"`), a soft fade; it gets one quiet beat after it.
- A twist (`twist: true`) at about one third and two thirds, never only at the end.
- Lengths differ from scene to scene: never 6 scenes of the same length.
- Transitions only where the story changes phase; everything else is a cut.

## Banned stock moves
- Openings: "Xin chào các bạn", "Hôm nay chúng ta sẽ cùng tìm hiểu", "Bạn có biết…?" with no answer.
- Endings: "Tìm hiểu thêm", "Đăng ký ngay", "Hãy để lại bình luận", a call to action that leads nowhere.
- Filler words on screen: "Thống kê cho thấy", "Minh họa", "Kết luận".
- More than 2 popped words (`emphasis`) in a line, or a pop on every line.
- Stock "AI future" pictures: robots, glowing brains, blue circuit boards.

## Check (Ollie checks the same list)
Every scene has a visual? Poses follow the line and change? Scene lengths vary, emotion scenes longer? Fades only on story beats, a twist by mid-video? No banned opening, ending or filler?
