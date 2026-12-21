---
name: landing-page
title: Landing page
description: A one-goal page that turns a click into a sign-up.
agents: [inky]
---
# Landing page
- One goal, one CTA, repeated above the fold and at the end.
- Headline = the promise for the segment that clicked; sub-headline = how and the proof.
- Sections: problem in their words → the offer → what they get (3 bullets) → proof → FAQ answering the top objections → CTA.
- Match the language and the promise of the post that sent the click.
- Ask for the minimum (name and email).

## Review, don't edit
The crew reviews the owner's page and proposes changes; it never edits the site. Audit it with `web.audit`, then save one finding per problem with `audit.findings`: what is wrong (and why it costs sign-ups), the exact replacement copy or layout, the evidence and the sources.

What `web.audit` measures, and how to use it:
- **Buttons, clicked for real** (`ctaTests`): say what a button does only from these results, never from where the form sits. If the hero button already scrolls to the form and focuses the email field, the problem (if any) is distance or friction, not "no destination". Never propose what the page already has (a sticky bar, an anchor link).
- **Phone, tablet, desktop**: sideways scroll, the main button on the first screen (a sticky bar counts), tap targets under 24 px, text under 12 px. Most clicks from Facebook and Instagram arrive on a phone.
- **Search (SEO)**: title 30–65 characters, description 70–160, one H1, headings in order, alt text, canonical, language, Open Graph preview, indexable, robots.txt and sitemap.
- **AI answers (GEO)**: AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended) allowed in robots.txt; the text is in the HTML without JavaScript; structured data (Book, Person, Organization, FAQPage) with the exact facts; question-and-answer headings for the top objections; an llms.txt that states the facts in plain lines; one clear entity per name (book, authors, company), always written the same way.
- **Speed**: LCP under 2.5 s, CLS under 0.1, page weight.
- Page-wide problems (search, AI answers, speed) use section -1.

## Check the claims against the sources
`web.audit` returns the crew's sources (S1, S2…: the brand kit, campaign files, company brain). Compare every claim on the page (title, authors, launch date, prices and the price ladder, proof such as list rankings, endorsements, perks) with them and with your task brief. Each difference is a finding with category `conflict`: quote the page and the source in `evidence` ("Page: 'out January 2027' · S1: 'out 23 Feb 2027'") and list the ids in `sources` ("S1", "Task brief", "Live page"). When a source is missing or unsure, say so instead of guessing.

## Facts about the world: search, don't remember
Your memory of people, organisations, dates and events is out of date. Before you write a finding about a public fact (someone's birth or death year, a title, a company, an event), check it with `web.search` and put the result's URL in `sources`. If the search confirms the page, there is no finding. If you cannot check it, do not propose a fix from memory: at most a low-severity finding that starts with "Not verified:" and asks the owner to confirm.
