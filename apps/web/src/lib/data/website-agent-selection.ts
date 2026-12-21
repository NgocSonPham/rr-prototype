"use client"

// The selected website agent is a signed-user convenience. It lives in memory
// for the current session (keyed by workspace and signed user) so Create and
// the directory still hand it over when localStorage is blocked. localStorage
// is optional persistence for a reload, and is always scoped to the signed
// user so two users of one workspace on one browser never share a selection.

type SessionClient = {
  auth: {
    getSession(): Promise<{ data: { session: { user: { id: string } } | null } }>
  }
}

const selected = new Map<string, string>()

const persistedKey = (workspaceId: string, userId: string) => `rr:website-agent:${userId}:${workspaceId}`
const memoryKey = (workspaceId: string, userId: string | null) => userId ? `${userId}:${workspaceId}` : workspaceId

export function readSelectedAgentId(workspaceId: string, userId: string | null): string | null {
  const remembered = selected.get(memoryKey(workspaceId, userId))
  if (remembered) return remembered
  if (!userId) return null
  try {
    return window.localStorage.getItem(persistedKey(workspaceId, userId))
  } catch {
    return null
  }
}

async function signedUserId(client: SessionClient): Promise<string | null> {
  try {
    const { data } = await client.auth.getSession()
    return data.session?.user.id ?? null
  } catch {
    return null
  }
}

export async function rememberSelectedAgent(client: SessionClient, workspaceId: string, agentId: string): Promise<void> {
  const userId = await signedUserId(client)
  selected.set(memoryKey(workspaceId, userId), agentId)
  if (!userId) return
  try {
    window.localStorage.setItem(persistedKey(workspaceId, userId), agentId)
  } catch {
    // Storage is optional; the in-memory handoff already carries the choice.
  }
}