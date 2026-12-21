import type { Row } from "@rr/db"
import type { getClient } from "./client"
import type { WebsiteInboxScope } from "./website-inbox"

type Client = NonNullable<ReturnType<typeof getClient>>
export type WebsiteOperatorScope = WebsiteInboxScope & { agentId: string }
export type WebsiteOperatorNote = Pick<Row<"widget_operator_notes">, "id" | "body" | "created_at"> & { own: boolean }

export async function canManageWebsiteConversation(client: Client, workspaceId: string, userId: string) {
  const { data: membership, error: roleError } = await client.from("members").select("role")
    .eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle()
  if (roleError) throw new Error("Your operator permissions could not be loaded.")
  return Boolean(membership && ["owner", "admin", "member"].includes(membership.role))
}

export async function readWebsiteOperatorNotes(client: Client, scope: WebsiteInboxScope, conversationId: string) {
  const { data: session } = await client.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error("Sign in again to load internal notes.")
  if (!(await canManageWebsiteConversation(client, scope.workspaceId, userId))) return { canOperate: false, notes: [] }

  const { data, error } = await client.from("widget_operator_notes")
    .select("id, body, created_at, author_id, widget_conversations!inner(id)")
    .eq("conversation_id", conversationId)
    .eq("widget_conversations.workspace_id", scope.workspaceId)
    .eq("widget_conversations.widget_id", scope.widgetId)
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(100)
  if (error) throw new Error("Internal notes could not be loaded.")
  const notes: WebsiteOperatorNote[] = data.map(({ author_id, ...note }) => ({
    id: note.id, body: note.body, created_at: note.created_at, own: author_id === userId,
  }))
  return { canOperate: true, notes, limited: notes.length === 100 }
}

type OperatorAction = { action: "hold" | "resume" | "close" | "answer" } |
  { action: "reply" | "note"; text: string; requestId: string }

const OPERATOR_ERRORS: Record<string, string> = {
  not_signed_in: "Sign in again to manage this chat.",
  forbidden: "Your workspace role cannot manage this chat.",
  unavailable: "The selected chat is unavailable.",
  closed: "This chat is closed.",
  conflict: "This message could not be saved with that request ID.",
  invalid: "Enter a message of 4,000 characters or fewer.",
  nothing: "There is no visitor message waiting for an answer.",
  paused: "Turn auto-reply on first.",
}

export async function writeWebsiteConversation(client: Client, scope: WebsiteOperatorScope, conversationId: string, operation: OperatorAction) {
  try {
    const { data } = await client.auth.getSession()
    if (!data.session) return { ok: false, error: OPERATOR_ERRORS.not_signed_in }
    const response = await fetch("/api/website-agent/inbox", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({
        workspace_id: scope.workspaceId, agent_id: scope.agentId, widget_id: scope.widgetId,
        conversation_id: conversationId, action: operation.action,
        ...("text" in operation ? { body: operation.text, request_id: operation.requestId } : {}),
      }),
    })
    if (response.ok) return { ok: true }
    const { error } = await response.json()
    return { ok: false, error: OPERATOR_ERRORS[error] ?? "The chat could not be updated. Try again." }
  } catch {
    return { ok: false, error: "The chat could not be updated. Try again." }
  }
}
