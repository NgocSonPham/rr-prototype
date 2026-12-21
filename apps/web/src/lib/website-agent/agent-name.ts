// The rules for an assistant's name, shared by every place a name is typed
// (Create, Duplicate, onboarding, the header rename, Behaviour) and by the
// server routes. The database checks the same rules (website_agents trigger,
// 20261213270000_conversation_read_spam.sql).

export const AGENT_NAME_MAX = 40

/** Trimmed, with one space between words. */
export function normalizeAgentName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

/** Why a typed name cannot be saved, or null when it can. */
export function agentNameError(raw: string): string | null {
  const name = normalizeAgentName(raw)
  if (!name) return "Enter a name for the assistant."
  if ([...name].length > AGENT_NAME_MAX) return `Use ${AGENT_NAME_MAX} characters or fewer.`
  return null
}

/** "Consultant (copy)", with the source name shortened so the copy fits. */
export function copyName(source: string): string {
  const suffix = " (copy)"
  const room = AGENT_NAME_MAX - suffix.length
  const chars = [...normalizeAgentName(source)]
  return `${chars.length > room ? chars.slice(0, room - 1).join("").trimEnd() + "…" : chars.join("")}${suffix}`
}

/** Shown when another assistant of the project already has the name (ignoring case and spaces). */
export const NAME_TAKEN = "You already have an assistant with this name. Choose another name."

/** The form two names are compared in: "  QA  Sales" and "qa sales" are the same. */
export function agentNameKey(raw: string): string {
  return normalizeAgentName(raw).toLowerCase()
}
