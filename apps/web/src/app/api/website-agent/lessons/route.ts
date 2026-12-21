import { z } from "zod"
import { ConnectError } from "@/lib/connect/oauth"
import { adminClient, bearer, callerFromToken, json } from "@/lib/connect/server"
import { LESSON_BODY_LIMIT, LESSON_TITLE_LIMIT } from "@/lib/website-agent/lesson-source"

const scope = {
  workspaceId: z.uuid(),
  agentId: z.uuid(),
  widgetId: z.uuid(),
  lessonId: z.uuid(),
}
const authored = {
  title: z.string().trim().min(1).refine((value) => [...value].length <= LESSON_TITLE_LIMIT),
  body: z.string().trim().min(1).refine((value) => [...value].length <= LESSON_BODY_LIMIT),
}
const lessonRevision = z.uuid()
const inputSchema = z.discriminatedUnion("action", [
  z.object({ ...scope, ...authored, action: z.literal("propose"), conversationId: z.uuid() }),
  z.object({ ...scope, ...authored, action: z.literal("edit"), lessonRevision }),
  z.object({ ...scope, action: z.literal("dismiss"), lessonRevision }),
  z.object({
    ...scope, action: z.literal("apply"), lessonRevision,
    liveVersionId: z.uuid().nullable(), draftRevision: z.uuid().nullable(),
  }),
])

const STATUS: Record<string, number> = {
  invalid: 400, forbidden: 403, unavailable: 404, draft_conflict: 409, lesson_conflict: 409,
}

export async function POST(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const parsed = inputSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return json({ error: "invalid" }, 400)
    const input = parsed.data
    const caller = await callerFromToken(token)
    const admin = adminClient()
    if (!admin) return json({ error: "write_failed" }, 503)

    const { data, error } = await admin.rpc("review_website_agent_lesson", {
      p_actor_id: caller.user.id,
      p_workspace_id: input.workspaceId,
      p_agent_id: input.agentId,
      p_widget_id: input.widgetId,
      p_lesson_id: input.lessonId,
      p_action: input.action,
      ...("title" in input ? { p_title: input.title, p_body: input.body } : {}),
      ...("lessonRevision" in input ? { p_lesson_revision: input.lessonRevision } : {}),
      ...(input.action === "propose" ? {
        p_conversation_id: input.conversationId,
        p_author_name: [...caller.name.trim()].slice(0, 120).join("") || "Workspace operator",
      } : {}),
      ...(input.action === "apply" ? {
        p_live_version_id: input.liveVersionId,
        p_draft_revision: input.draftRevision,
      } : {}),
    })
    if (error?.code === "40001") return json({ error: "draft_conflict" }, 409)
    if (error || !data) return json({ error: "write_failed" }, 503)
    return data === "ok" ? json({ ok: true }) : json({ error: data }, STATUS[data] ?? 503)
  } catch (error) {
    if (error instanceof ConnectError && error.code === "not_signed_in") return json({ error: "not_signed_in" }, 401)
    return json({ error: "write_failed" }, 503)
  }
}
