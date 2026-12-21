import { z } from "zod"
import { adminClient, bearer, callerFromToken, json, resolveWorkspace } from "../../connect/server"
import { ConnectError } from "../../connect/oauth"
import type { AgentModel } from "../types"
import { QaError } from "./errors"
import {
  openQaRun, openQaSource, qaCatalog, qaVersions, resolveQaScope, saveQaRun, tryQaTurn,
} from "./service"

const scopeFields = {
  workspaceId: z.uuid(),
  agentId: z.uuid(),
  widgetId: z.uuid(),
}
const runFields = {
  runId: z.uuid(),
  target: z.enum(["live", "draft"]),
  versionId: z.uuid(),
  revision: z.uuid(),
}
const qaInput = z.discriminatedUnion("action", [
  z.object({ ...scopeFields, action: z.literal("versions") }),
  z.object({ ...scopeFields, action: z.literal("list") }),
  z.object({ ...scopeFields, action: z.literal("open"), runId: z.uuid() }),
  z.object({ ...scopeFields, action: z.literal("source"), runId: z.uuid(), turnId: z.uuid(), sourceId: z.uuid() }),
  z.object({
    ...scopeFields, ...runFields, action: z.literal("send"),
    turnId: z.uuid(), question: z.string().trim().min(1).max(2000),
  }).strict(),
  z.object({
    ...scopeFields, ...runFields, action: z.literal("save"),
    checks: z.array(z.enum(["service", "grounding", "turn_checks"])).min(1).max(3),
    turnCount: z.number().int().min(1).max(20),
  }),
])

export async function handleQa(request: Request, model: AgentModel | null): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const input = qaInput.safeParse(await request.json().catch(() => null))
    if (!input.success) return json({ error: "invalid_request" }, 400)
    const body = input.data
    const caller = await callerFromToken(token)
    const workspaceId = await resolveWorkspace(caller, body.workspaceId)
    const scope = await resolveQaScope(caller, { workspaceId, agentId: body.agentId, widgetId: body.widgetId })
    const admin = adminClient()
    if (!admin) return json({ error: "qa_unavailable" }, 503)
    if (body.action === "source") return json(await openQaSource(admin, scope, body.runId, body.turnId, body.sourceId))
    const versions = await qaVersions(caller.client, scope)
    switch (body.action) {
      case "versions": return json({ versions, canWrite: scope.canWrite })
      case "list": return json(await qaCatalog(admin, scope, versions))
      case "open": return json(await openQaRun(admin, scope, versions, body.runId))
      case "send": {
        return json(await tryQaTurn(admin, scope, versions, body, body.turnId, body.question, model))
      }
      case "save": return json(await saveQaRun(admin, scope, versions, body, [...new Set(body.checks)], body.turnCount))
    }
  } catch (error) {
    if (error instanceof QaError) return json({ error: error.code }, error.status)
    if (error instanceof ConnectError) {
      if (error.code === "not_signed_in") return json({ error: error.code }, 401)
      if (error.code === "not_member") return json({ error: error.code }, 403)
    }
    return json({ error: "qa_unavailable" }, 503)
  }
}
