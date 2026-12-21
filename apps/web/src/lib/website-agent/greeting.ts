// The website chat's first message. A site whose greeting was never written
// (empty, or the old database default that named "Coco" whatever the
// assistant was called) greets with the assistant's own name, in the language
// chosen when it was created. A greeting the owner wrote is used as written.

/** chat_widgets.greeting's database default (20261209181500). */
export const LEGACY_DEFAULT_GREETING = "Hi! I'm Coco. Ask me anything about us."

export function defaultGreeting(name: string, locale: string | null | undefined): string {
  const who = name.trim()
  if (locale === "vi") return who ? `Xin chào! Mình là ${who}. Mình có thể giúp gì cho bạn?` : "Xin chào! Mình có thể giúp gì cho bạn?"
  return who ? `Hi! I'm ${who}. How can I help?` : "Hi! How can I help?"
}

/** True when the stored greeting was never written by the owner. */
export function isAutomaticGreeting(stored: string | null | undefined): boolean {
  const text = stored?.trim() ?? ""
  return !text || text === LEGACY_DEFAULT_GREETING
}

/** The greeting visitors see. */
export function greetingFor(stored: string | null | undefined, name: string, locale: string | null | undefined): string {
  return isAutomaticGreeting(stored) ? defaultGreeting(name, locale) : stored!.trim()
}
