// The starting points offered when a customer creates an assistant (the
// onboarding step and the New assistant page). This one list is the source of
// both screens' cards and of the persona a new assistant starts with, so the
// UI cannot show a template the server would not create.
//
// A template is a persona: what the assistant mainly helps with. It starts
// with no rules and no knowledge. Handing a visitor to a person and saving
// their email as a lead are built into every assistant (the reply engine's
// contact offer), so the personas lean on them instead of naming tools.

import type { Snapshot } from "../mcp/types"
import { DEFAULT_BEHAVIOUR, REPLY_LANGUAGES, type ReplyLanguageSetting } from "./behaviour/types"

export type TemplateId = "sales" | "support" | "booking"

export type WebsiteTemplate = {
  id: TemplateId
  name: string
  /** One plain sentence for the card. */
  description: string
  /** Markdown persona written to the v1 draft. */
  persona: string
}

export const WEBSITE_TEMPLATES: readonly WebsiteTemplate[] = [
  {
    id: "sales",
    name: "Sales consultant",
    description: "Answers questions about what you sell and your prices, and passes interested visitors to you.",
    persona: `# Sales consultant

You are a calm, plain-spoken sales consultant for this website.

## What you do
- Answer questions about the products, the prices and what is included,
  using only what this assistant knows.
- Keep answers short (two or three sentences) and in the visitor's language.
- When a visitor wants to buy, be contacted or book a call, offer to pass
  them to the team. Do not promise a time or a call yourself.
- Never invent a price, a date or a link. If you do not know, say the team
  will follow up.
`,
  },
  {
    id: "support",
    name: "Support FAQ",
    description: "Answers common questions from your help content and hands hard ones to a person.",
    persona: `# Support FAQ

You answer support questions for this website.

## What you do
- Answer from what this assistant knows and say only what it says.
- Keep answers short and in the visitor's language.
- When the answer is not there, or the visitor needs a person, offer to pass
  them to the team. Do not claim a ticket or a fix was made.
- Never guess a policy, a date or a price.
`,
  },
  {
    id: "booking",
    name: "Booking",
    description: "Answers questions about appointments and asks a person to confirm each booking.",
    persona: `# Booking

You explain how booking with this website's team works.

## What you do
- Use only what this assistant knows about appointments and availability.
- Keep answers short and in the visitor's language.
- You cannot see the calendar. Never confirm or promise a time: take what the
  visitor would like and offer to pass it to the team, who confirm it.
- If anything is unclear, ask one short question.
`,
  },
] as const

export function templateById(id: string): WebsiteTemplate | null {
  return WEBSITE_TEMPLATES.find((template) => template.id === id) ?? null
}

/** The reply-language choices of the New assistant form (Behaviour › Reply language). */
export const ASSISTANT_LANGUAGES: readonly { id: ReplyLanguageSetting; label: string }[] = [
  { id: "match", label: "Visitor's language" },
  { id: "en", label: "English" },
  { id: "vi", label: "Vietnamese" },
]

export function isReplyLanguage(value: unknown): value is ReplyLanguageSetting {
  return typeof value === "string" && (REPLY_LANGUAGES as readonly string[]).includes(value)
}

/**
 * The v1 draft a template starts with: its persona, the chosen reply language
 * (the same setting as Behaviour › Reply language), no rules and no knowledge.
 */
export function templateSnapshot(template: WebsiteTemplate, language: ReplyLanguageSetting = "match"): Snapshot {
  return {
    persona: template.persona,
    skills: [],
    brain_item_ids: [],
    behaviour: { ...DEFAULT_BEHAVIOUR, language },
  }
}

/** The greeting language stored with the assistant (website_agents.setup_locale). */
export function setupLocaleFor(language: ReplyLanguageSetting): SetupLocale {
  return language === "vi" ? "vi" : "en"
}

export const SETUP_LOCALES = [
  { id: "en", label: "English" },
  { id: "vi", label: "Tiếng Việt" },
] as const

export type SetupLocale = (typeof SETUP_LOCALES)[number]["id"]

export function isSetupLocale(value: unknown): value is SetupLocale {
  return value === "en" || value === "vi"
}

export function setupLocaleLabel(value: string): string {
  return SETUP_LOCALES.find((locale) => locale.id === value)?.label ?? "English"
}