import type { Row } from "@rr/db"
import type { getClient } from "./client"
import { canManageWebsiteConversation, type WebsiteOperatorScope } from "./website-operator"

type Client = NonNullable<ReturnType<typeof getClient>>
export type LessonState = Row<"website_agent_lessons">["state"]
export type Lesson = Pick<Row<"website_agent_lessons">,
  "id" | "conversation_id" | "author_id" | "author_name" | "title" | "body" | "revision" | "created_at"
>
export const LESSONS_PAGE_SIZE = 24

type DraftBase = { liveVersionId: string | null; draftRevision: string | null }
type Authored = { title: string; body: string }
type LessonAction = { lessonId: string } & (
  | ({ action: "propose"; conversationId: string } & Authored)
  | ({ action: "edit"; lessonRevision: string } & Authored)
  | { action: "dismiss"; lessonRevision: string }
  | ({ action: "apply"; lessonRevision: string } & DraftBase)
)

export async function readWebsiteLessons(
  client: Client, scope: WebsiteOperatorScope, state: LessonState, page: number, signal: AbortSignal,
) {
  const { data: session } = await client.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error("Sign in again to load lessons.")
  const { workspaceId, agentId, widgetId } = scope
  const lessonsTable = () => client.from("website_agent_lessons")
  const start = page * LESSONS_PAGE_SIZE
  const [items, proposed, agent, draft, canWrite] = await Promise.all([
    lessonsTable().select("id, conversation_id, author_id, author_name, title, body, revision, created_at", { count: "exact" })
      .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("widget_id", widgetId).eq("state", state)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(start, start + LESSONS_PAGE_SIZE - 1).abortSignal(signal),
    state === "proposed" ? null : lessonsTable().select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("widget_id", widgetId).eq("state", "proposed")
      .abortSignal(signal),
    client.from("website_agents").select("live_version_id").eq("workspace_id", workspaceId).eq("id", agentId)
      .abortSignal(signal).maybeSingle(),
    client.from("website_agent_versions").select("revision").eq("workspace_id", workspaceId)
      .eq("agent_id", agentId).eq("state", "draft").abortSignal(signal).maybeSingle(),
    canManageWebsiteConversation(client, workspaceId, userId),
  ])
  const proposedCount = proposed ? proposed.count : items.count
  if (items.error || items.count === null || proposed?.error || proposedCount === null || agent.error || !agent.data || draft.error) {
    throw new Error("The site's lessons could not be loaded.")
  }
  return {
    items: items.data, total: items.count, proposedCount, canWrite, userId,
    base: { liveVersionId: agent.data.live_version_id, draftRevision: draft.data?.revision ?? null },
  }
}

const ERRORS: Record<string, string> = {
  not_signed_in: "Sign in again to manage lessons.",
  forbidden: "Your workspace role or authorship does not allow this action.",
  invalid: "Enter a title and lesson within the displayed limits.",
  unavailable: "The conversation or lesson is unavailable for this site.",
  lesson_conflict: "This proposal changed. Reload lessons to review its current state.",
  draft_conflict: "The draft or live version changed. Reload lessons before applying.",
}
const WRITE_ERROR = "The lesson could not be saved. Try again."

export async function writeWebsiteLesson(client: Client, scope: WebsiteOperatorScope, action: LessonAction) {
  try {
    const { data } = await client.auth.getSession()
    if (!data.session) return { error: ERRORS.not_signed_in, conflict: false }
    const response = await fetch("/api/website-agent/lessons", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ ...scope, ...action }),
    })
    if (response.ok) return { error: null, conflict: false }
    const { error } = await response.json()
    return { error: ERRORS[error] ?? WRITE_ERROR, conflict: response.status === 409 }
  } catch {
    return { error: WRITE_ERROR, conflict: false }
  }
}
