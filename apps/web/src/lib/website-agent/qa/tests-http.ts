// POST /api/website-agent/tests — the Test tab.
//
// { workspaceId, agentId, widgetId, action, ... } from a signed-in member.
// `list` reads; `add`, `update`, `remove`, `removeMany`, `tag`, `start`, `case` and `finish` need a writer
// role (owner, admin, member) in the signed active project.

import { z } from "zod"
import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveActiveWorkspace, resolveWorkspace } from "../../connect/server"
import { QaError } from "./errors"
import { TEST_ERRORS, TEST_LIMITS } from "./owner-tests"
import { qaVersions, resolveQaScope } from "./service"
import {
  addTest, finishTestRun, listTests, removeTest, removeTests, runTestCase, startTestRun, tagTests, updateTest, type TestDeps,
} from "./tests-service"

const scope = { workspaceId: z.uuid(), agentId: z.uuid(), widgetId: z.uuid() }
const tags = z.array(z.string().trim().min(1).max(TEST_LIMITS.tag)).max(TEST_LIMITS.tags)
const testIds = z.array(z.uuid()).min(1).max(TEST_LIMITS.perAgent)
const input = z.discriminatedUnion("action", [
  z.object({ ...scope, action: z.literal("list") }),
  z.object({
    ...scope, action: z.literal("add"),
    question: z.string().trim().min(1).max(TEST_LIMITS.question),
    expectation: z.string().trim().min(1).max(TEST_LIMITS.expectation),
    tags: tags.optional(),
  }),
  z.object({
    ...scope, action: z.literal("update"), testId: z.uuid(),
    question: z.string().trim().min(1).max(TEST_LIMITS.question),
    expectation: z.string().trim().min(1).max(TEST_LIMITS.expectation),
    tags: tags.optional(),
  }),
  z.object({ ...scope, action: z.literal("remove"), testId: z.uuid() }),
  z.object({ ...scope, action: z.literal("removeMany"), testIds }),
  z.object({ ...scope, action: z.literal("tag"), testIds, add: tags, remove: tags }),
  z.object({ ...scope, action: z.literal("start") }),
  z.object({ ...scope, action: z.literal("case"), runId: z.uuid(), key: z.string().min(1).max(120) }),
  z.object({ ...scope, action: z.literal("finish"), runId: z.uuid(), outcome: z.enum(["done", "stopped", "unavailable"]) }),
])

function failure(code: string, status: number): Response {
  return json({ error: code, message: TEST_ERRORS[code] ?? TEST_ERRORS.tests_unavailable }, status)
}

export async function handleTests(request: Request, deps: TestDeps): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return failure("not_signed_in", 401)
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return failure("invalid_request", 400)
    const body = parsed.data
    const caller = await callerFromToken(token)
    const workspaceId = body.action === "list"
      ? await resolveWorkspace(caller, body.workspaceId)
      : await resolveActiveWorkspace(caller, body.workspaceId)
    const authorized = await resolveQaScope(caller, { workspaceId, agentId: body.agentId, widgetId: body.widgetId })
    const admin = adminClient()
    if (!admin) return failure("tests_unavailable", 503)
    switch (body.action) {
      case "list": return json(await listTests(admin, authorized, await qaVersions(caller.client, authorized)))
      case "add": return json(await addTest(admin, authorized, body.question, body.expectation, body.tags))
      case "update": return json(await updateTest(admin, authorized, body.testId, body.question, body.expectation, body.tags))
      case "remove": return json(await removeTest(admin, authorized, body.testId))
      case "removeMany": return json(await removeTests(admin, authorized, body.testIds))
      case "tag": return json(await tagTests(admin, authorized, body.testIds, body.add, body.remove))
      case "start": return json(await startTestRun(admin, authorized, await qaVersions(caller.client, authorized)))
      case "case": return json(await runTestCase(admin, authorized, body.runId, body.key, deps))
      case "finish": return json(await finishTestRun(admin, authorized, body.runId, body.outcome))
    }
  } catch (error) {
    if (error instanceof QaError) return failure(error.code, error.status)
    if (error instanceof ConnectError) {
      if (error.code === "not_signed_in") return failure(error.code, 401)
      if (error.code === "not_member") return failure(error.code, 403)
      if (error.code === "not_active_workspace") return failure(error.code, 409)
    }
    console.error(`[tests] ${error instanceof Error ? error.message : String(error)}`)
    return failure("tests_unavailable", 503)
  }
}
