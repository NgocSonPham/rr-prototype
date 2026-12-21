// Hide test fixtures only in the local Book 2 presentation. Membership stays intact.
const hidden = new Set(
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_BOOK2_REHEARSAL
    ? process.env.NEXT_PUBLIC_REHEARSAL_HIDDEN_PROJECTS?.split(",").filter(Boolean)
    : [],
)

export function visibleInRehearsal(projectId: string | null) {
  return !projectId || !hidden.has(projectId)
}
