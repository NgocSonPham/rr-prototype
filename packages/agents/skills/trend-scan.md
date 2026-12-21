---
name: trend-scan
title: Trend and news scan
description: How Scout scans trends and hot news for the audience every few hours, keeps only what is verified and relevant, and hands content angles to the crew.
agents: [scout]
---
# Trend and news scan

## Sources (search, then read)
- News on the audience's topics in their language (for Vietnamese tech workers: Vietnamese tech and business news, plus major international AI and labour-market news).
- What the audience is discussing: forums, public groups, Reddit/Threads/X threads, YouTube comments found through search.
- Official data: company announcements, labour statistics, research reports.

## Steady sources first (they rarely block)
- Read RSS feeds with `web.read` before searching: https://vnexpress.net/rss/tin-moi-nhat.rss, https://vnexpress.net/rss/kinh-doanh.rss, https://vnexpress.net/rss/so-hoa.rss, https://tuoitre.vn/rss/tin-moi-nhat.rss, https://thanhnien.vn/rss/home.rss, https://cafef.vn/trang-chu.rss.
- Then `web.search` with a short query in the audience's language (field `query`), and read 2 to 3 of the best results.
- A site that refuses (403, 429, empty page): skip it and use another; do not retry it in the same scan. Google Trends often answers 429: use the RSS feeds instead.

## Keep an item only if
1. It is recent (state the date) and from a source you can link.
2. It matters to the audience's pains or goals (jobs, skills, income, tools).
3. You can add value: an explanation, a consequence, a practical step, a counter-view.

## For each kept item, write
- **What happened** (one line, with date and source URL).
- **Why it matters to this audience** (one line).
- **Angle**: the post idea, the content pillar, and a value hook (see attention-without-bait).
- **Shelf life**: hours (hot news), days (trend), evergreen.
- **Risk**: unverified, sensitive, or likely to start a flame war. Flag rather than drop.

## Rules
- Never present a rumour as fact; never invent numbers or quotes.
- Prefer one strong item over five weak ones.
- Save the scan to the blackboard (key trends-<YYYY-MM-DD>.md) so writers and Brand memory can use it.
