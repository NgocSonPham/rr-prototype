---
name: profile-setup
title: Page and profile setup kit
description: How to fill an empty Facebook Page or a personal LinkedIn profile for a launch: name, intro, about, button, pinned post, images and featured links, written as a kit for the owner to approve.
agents: [inky]
---
# Page and profile setup kit

An empty Page or profile loses the visitor a good post sends. Before the first posts, it must say who this is, what the reader gets and what to do next.

## What you deliver
You never change the real Page or profile: you write a **kit** (fields ready to paste, images to make, manual steps) that Sonny approves, then applies.

End your reply with one JSON block, one object per profile:

```json
{"profiles": [
  {"platform": "facebook", "name": "…", "handle": "…", "category": "…",
   "bio": "…", "about": "…", "cta": {"label": "Sign up", "url": "https://…"},
   "website": "https://…", "location": "…",
   "pinned_post": "…",
   "profile_image_note": "…", "cover_image_note": "…",
   "checklist": ["…", "…"]},
  {"platform": "linkedin", "name": "…", "headline": "…", "about": "…",
   "cta": {"label": "Visit my website", "url": "https://…"}, "location": "…",
   "featured": [{"title": "…", "url": "https://…", "description": "…"}],
   "profile_image_note": "…", "cover_image_note": "…",
   "checklist": ["…"]}
]}
```

## Facebook Page
- **Name**: the brand or book as people search for it. No slogans in the name.
- **Category**: the closest real Facebook category (for a book: "Book" or "Author"; for the company: "Education" or "Business consultant").
- **Intro (bio)**: at most 101 characters. Who it is for and the promise, in plain words.
- **About / description**: at most 255 characters. What the reader gets, the proof you are allowed to use, the next step.
- **Button**: one action that matches the campaign goal (Sign up → the VIP list URL). The URL is the campaign's landing page, exactly as given.
- **Pinned post**: a welcome post (60–120 words) that tells a new visitor what this Page is, what is coming, and the one link to join. Follow the Facebook Page playbook for the first line.
- **Images**: describe the profile photo (logo or book cover, readable at 40 px) and the cover (1640×624, nothing important at the edges, the offer in five words at most). Use the brand kit colours.
- **Checklist**: the manual steps in order (username, button, pinned post, messaging greeting, first invites).

## LinkedIn (personal profile)
- The profile is the person in "Who each channel speaks as" (a real author from the brand kit), even when the connected account belongs to someone else for testing. Name, headline and about are that person's, with their real role; never make the account owner an author.
- **Headline**: at most 220 characters. Role + who you help + the launch, readable in a search result. No hashtags, no emoji strings.
- **About**: at most 2,600 characters; the first 260 show before "see more", so they must carry the point. First person, plainspoken, one clear next step with the link.
- **Featured**: 2–3 items (landing page, best post, Book 1 with a real link).
- **Custom button**: "Visit my website" to the campaign landing page, if the profile can show one.
- **Banner**: 1584×396; the offer and the date in a few words, safe area away from the photo on the left.
- **Checklist**: the steps to apply it.

## Rules
- Only claims from the brand kit and the brief. No follower counts, awards or endorsements that are not in the sources.
- Dates, prices and names exactly as in the brief. If something is missing, write the field as "ASK SONNY: …" rather than inventing it.
- English unless the brief names another language for that platform.
