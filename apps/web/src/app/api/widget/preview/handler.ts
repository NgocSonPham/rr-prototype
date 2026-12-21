// POST /api/widget/preview — the portal's practice chat.
//
// The practice chat is the real widget bundle (public/dist/rr-widget-chat.js)
// mounted inside the portal. It talks to this route instead of /api/widget:
//
// - Authorized by the signed-in workspace member (Supabase bearer token and
//   membership, the same check as /api/website-agent/qa), never by a visitor
//   token or the widget's allowed origins. Same-origin only: no CORS headers,
//   and a cross-site Origin or Sec-Fetch-Site is refused.
// - Answers from the chosen version (the draft by default) through the private
//   Try store (website_agent_qa_runs, via tryQaTurn). It never creates visitor
//   conversations or messages, so nothing reaches the inbox, lessons or the
//   visitor rate limits.
// - Streams the checked reply in the same SSE frames as /api/widget/stream, so
//   the widget renders it with the same code.
//
// Actions: config (the widget look plus the selected version), stream (one
// turn), save (keep the practice chat as a test run).

import { createHash } from "node:crypto"
import { z } from "zod"
import { adminClient, bearer, callerFromToken, resolveWorkspace, type Db } from "../../../../lib/connect/server"
import { ConnectError } from "../../../../lib/connect/oauth"
import { MAX_MESSAGE_CHARS } from "../../../../lib/widget-core"
import { sseFrame } from "../../../../lib/website-agent/http"
import { QaError } from "../../../../lib/website-agent/qa/errors"
import { openQaRun, qaVersions, resolveQaScope, saveQaRun, tryQaTurn } from "../../../../lib/website-agent/qa/service"
import { QA_CHECKS, type QaCheck, type QaScope, type QaTurn, type QaVersions } from "../../../../lib/website-agent/qa/types"
import { detectLanguage, splitSentences } from "../../../../lib/website-agent/text"
import type { AgentModel } from "../../../../lib/website-agent/types"
import { widgetLook } from "../config"

type AuthorizedScope = Awaited<ReturnType<typeof resolveQaScope>>
export type PreviewAccess = { scope: AuthorizedScope; versions: QaVersions }

export type PreviewDeps = {
  model: AgentModel | null
  /** Resolves the signed-in member's scope. Tests replace it; the default checks the session and membership. */
  authorize?: (token: string, scope: QaScope) => Promise<PreviewAccess>
  admin?: () => Db | null
}

const HEADERS = {
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
}

const input = z.object({
  workspaceId: z.uuid(),
  agentId: z.uuid(),
  widgetId: z.uuid(),
  target: z.enum(["draft", "live"]).default("draft"),
  action: z.enum(["config", "stream", "save"]),
  conversation: z.uuid().optional(),
  draftRevision: z.uuid().optional(),
  previousRevisions: z.array(z.uuid()).max(1000).optional(),
  messageId: z.uuid().optional(),
  question: z.string().trim().min(1).max(MAX_MESSAGE_CHARS).optional(),
})

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: HEADERS })

/** Browsers always send Origin on POST; a cross-site page can never pass this. */
export function sameOriginRequest(request: Request) {
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin") return false
  const origin = request.headers.get("origin")
  if (!origin) return true
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host
  try {
    return new URL(origin).host === host.split(",")[0]!.trim()
  } catch {
    return false
  }
}

/** A stable UUID for a name, so retries land on the same row. */
export function previewId(...parts: string[]) {
  const hex = createHash("sha256").update(parts.join(":")).digest("hex")
  const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** One practice conversation keeps one private QA run per exact revision. */
export function previewRunId(authorId: string, conversation: string, version: { id: string; revision: string }) {
  return previewId("practice", authorId, conversation, version.id, version.revision)
}

// Draft saves rotate the QA lease, not the conversation. Accept only revision
// references and recover checked replies from this member's own practice runs.
// Never accept transcript text from the browser or copy old turns into a run.
async function priorDraftTurns(db: Db, scope: AuthorizedScope, runIds: string[], versionId: string): Promise<QaTurn[]> {
  if (!runIds.length) return []
  const byRun = new Map<string, QaTurn[]>()
  for (let offset = 0; offset < runIds.length; offset += 50) {
    const { data, error } = await db.from("website_agent_qa_runs").select("id, turns")
      .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("author_id", scope.authorId)
      .eq("target", "draft").eq("version_id", versionId).in("id", runIds.slice(offset, offset + 50))
    if (error) throw new Error("Practice history lookup failed")
    for (const row of data) byRun.set(row.id, row.turns as unknown as QaTurn[])
  }
  return runIds.flatMap(id => byRun.get(id) ?? []).filter(turn => turn.result.kind === "reply")
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
    // An earlier draft can inform the topic but cannot authorize an action.
    .map(turn => turn.result.kind === "reply" && turn.result.permission
      ? { ...turn, result: { ...turn.result, permission: undefined } } : turn)
}

async function memberAccess(token: string, requested: QaScope): Promise<PreviewAccess> {
  const caller = await callerFromToken(token)
  const workspaceId = await resolveWorkspace(caller, requested.workspaceId)
  const scope = await resolveQaScope(caller, { ...requested, workspaceId })
  return { scope, versions: await qaVersions(caller.client, scope) }
}

export function widgetPreviewHandler({ model, authorize = memberAccess, admin = adminClient }: PreviewDeps) {
  return async function POST(request: Request): Promise<Response> {
    if (!sameOriginRequest(request)) return fail("cross_origin", 403)
    const token = bearer(request)
    if (!token) return fail("not_signed_in", 401)
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return fail("invalid_request", 400)
    const body = parsed.data

    try {
      const { scope, versions } = await authorize(token, { workspaceId: body.workspaceId, agentId: body.agentId, widgetId: body.widgetId })
      const db = admin()
      if (!db) return fail("chat_not_configured", 503)
      // With no draft open, the draft is the live version: practise on that.
      const version = versions[body.target] ?? (body.target === "draft" ? versions.live : null)
      if (!version) return fail("no_version", 404)

      if (body.action === "config") {
        const { data: widget, error } = await db.from("chat_widgets")
          .select("id, workspace_id, agent_id, name, greeting, accent, reactions_enabled")
          .eq("id", scope.widgetId).eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).maybeSingle()
        if (error) throw new Error("Preview widget lookup failed")
        if (!widget) return fail("scope_not_found", 404)
        const { look } = await widgetLook(db, widget)
        return Response.json({
          ok: true, ...look, streaming: true, streamUrl: "/api/widget/preview",
          version, canWrite: scope.canWrite,
        }, { headers: HEADERS })
      }

      if (!body.conversation) return fail("no_conversation", 400)
      if (body.draftRevision && (version.target !== "draft" || version.revision !== body.draftRevision)) {
        return fail("stale_revision", 409)
      }
      const conversation = body.draftRevision ? previewId("personality", scope.widgetId, body.conversation) : body.conversation
      const key = { runId: previewRunId(scope.authorId, conversation, version), target: version.target, versionId: version.id, revision: version.revision }

      if (body.action === "save") {
        const run = await openQaRun(db, scope, versions, key.runId)
        if (!run.turns.length) return fail("empty_run", 409)
        const saved = await saveQaRun(db, scope, versions, key, Object.keys(QA_CHECKS) as QaCheck[], run.turns.length)
        return Response.json({ ok: true, runId: saved.id }, { headers: HEADERS })
      }

      const { messageId, question } = body
      if (!messageId || !question) return fail("invalid_request", 400)
      const encoder = new TextEncoder()
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(sseFrame(event, data)))
          try {
            const priorIds = body.draftRevision ? [...new Set(body.previousRevisions)]
              .filter(revision => revision !== version.revision)
              .map(revision => previewRunId(scope.authorId, conversation, { id: version.id, revision })) : []
            const previous = await priorDraftTurns(db, scope, priorIds, version.id)
            const run = await tryQaTurn(db, scope, versions, key, messageId, question, model, previous, "preview")
            const turn = run.turns.find(({ id }) => id === messageId)
            if (!turn) return send("error", { error: "reply_unavailable" })
            const { result } = turn
            if (result.kind === "error") return send("error", { error: result.code })
            // As on /api/widget, the form follows the language of the reply that offers it.
            const lang = result.offerEmail ? detectLanguage(result.text) : null
            const message = {
              id: previewId("reply", messageId),
              from: "coco",
              text: result.text,
              at: turn.at,
              sources: result.sources,
              ...(result.offerEmail && { offerEmail: true }),
              ...(lang && { lang }),
            }
            for (const sentence of splitSentences(message.text)) send("delta", { text: sentence })
            // A handoff flags the visitor's chat for a person but the assistant keeps answering; practice does the same.
            send("done", { message, handedOver: false, contactSent: false })
          } catch (error) {
            send("error", { error: error instanceof QaError ? error.code : "stream_failed" })
          } finally {
            controller.close()
          }
        },
      })
      return new Response(stream, {
        headers: { ...HEADERS, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
      })
    } catch (error) {
      if (error instanceof QaError) return fail(error.code, error.status)
      if (error instanceof ConnectError) {
        if (error.code === "not_signed_in") return fail(error.code, 401)
        if (error.code === "not_member") return fail(error.code, 403)
      }
      return fail("chat_unavailable", 503)
    }
  }
}
