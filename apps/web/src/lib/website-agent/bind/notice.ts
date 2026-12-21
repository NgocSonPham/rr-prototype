// The losing bind notice is raised by the binding form and shown by the
// Website agents view, not by the form itself. A normal store refresh can find
// the binding another submission won and replace the form with the connected
// site; keeping the notice in this small external store means that replacement
// does not discard it before the operator can read and act.
//
// It is scoped to the signed person, the project and the agent it was raised
// for. An ordinary agent selection, project switch or identity change fails the
// scope match, so the notice cannot surface on another agent's screen.

export type BindConflictNotice = {
  userId: string
  workspaceId: string
  agentId: string
  retainedSiteId: string
  retainedName: string
  retainedOrigin: string
  rejectedLabel: string
}

/** What the form knows when it loses the one-binding race. */
export type BindConflictCandidate = Omit<BindConflictNotice, "userId" | "workspaceId" | "agentId">

export type BindConflictScope = {
  userId?: string | null
  workspaceId?: string | null
  agentId?: string | null
}

export type BindConflictKey = {
  userId: string
  workspaceId: string
  agentId: string
}

/**
 * The notice only when every scoping key matches. A missing key never matches,
 * so an unfinished session or a screen before the agent resolves shows nothing.
 */
export function bindConflictFor(notice: BindConflictNotice | null, scope: BindConflictScope): BindConflictNotice | null {
  if (!notice) return null
  if (!scope.userId || !scope.workspaceId || !scope.agentId) return null
  if (notice.userId !== scope.userId) return null
  if (notice.workspaceId !== scope.workspaceId) return null
  if (notice.agentId !== scope.agentId) return null
  return notice
}

let current: BindConflictNotice | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

/** Raise the notice for the signed person, project and agent that lost. */
export function raiseBindConflict(candidate: BindConflictCandidate, scope: BindConflictKey): void {
  current = {
    ...candidate,
    userId: scope.userId,
    workspaceId: scope.workspaceId,
    agentId: scope.agentId,
  }
  emit()
}

/** Acknowledge or navigate: the notice is done for this attempt. */
export function clearBindConflict(): void {
  if (!current) return
  current = null
  emit()
}

export function readBindConflict(): BindConflictNotice | null {
  return current
}

export function subscribeBindConflict(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}