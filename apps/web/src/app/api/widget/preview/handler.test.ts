import { initialVoice } from "../../../../lib/website-agent/behaviour/personality"
import { describe, expect, it } from "vitest"
import type { Db } from "../../../../lib/connect/server"
import { ConnectError } from "../../../../lib/connect/oauth"
import { recoverTurn } from "../../../../lib/website-agent/turn"
import type { AgentModel } from "../../../../lib/website-agent/types"
import { parseFrame } from "../../../../widget/stream.js"
import { previewId, previewRunId, sameOriginRequest, widgetPreviewHandler, type PreviewAccess } from "./handler"

const scopeIds = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  agentId: "22222222-2222-4222-8222-222222222222",
  widgetId: "33333333-3333-4333-8333-333333333333",
}
const draft = { id: "44444444-4444-4444-8444-444444444444", revision: "55555555-5555-4555-8555-555555555555", number: 2, target: "draft" as const }
const conversation = "66666666-6666-4666-8666-666666666666"
const messageId = "77777777-7777-4777-8777-777777777777"
const brainId = "88888888-8888-4888-8888-888888888888"
const authorId = "99999999-9999-4999-8999-999999999999"

const access: PreviewAccess = {
  scope: {
    ...scopeIds, site: { id: scopeIds.widgetId, daily_cost_cap_usd: 5 }, liveId: null, authorId, canWrite: true,
  },
  versions: { live: null, draft },
}

type Call = { kind: "from" | "rpc"; name: string; ops: string[]; args?: Record<string, unknown> }

/** A Supabase stand-in that records every table and RPC the turn touches. */
function recordingDb(behaviour?: unknown, prior: unknown[] = []) {
  const calls: Call[] = []
  let turns: unknown[] = []
  const runRow = (extra: Record<string, unknown> = {}) => ({
    id: previewRunId(authorId, conversation, draft), workspace_id: scopeIds.workspaceId, agent_id: scopeIds.agentId,
    version_id: draft.id, version_number: draft.number, revision: draft.revision, target: "draft", author_id: authorId,
    turns, checks: [], pending_id: null, pending_lease: null, pending_until: null, saved_at: null, updated_at: "", ...extra,
  })
  const answer = (call: Call): { data: unknown; error: null } => {
    if (call.name === "website_agent_qa_runs") return { data: prior, error: null }
    if (call.name === "website_agent_versions") {
      return { data: { snapshot: { behaviour, persona: "Be brief.", skills: [], brain_item_ids: [brainId] }, number: 2 }, error: null }
    }
    if (call.name === "brain_items") {
      return { data: [{ id: brainId, kind: "product", title: "Price", body: "The ebook costs $19.", asks: ["price"] }], error: null }
    }
    return { data: null, error: null }
  }
  const builder = (call: Call) => {
    const chain: Record<string, unknown> = {}
    const result = () => Promise.resolve(answer(call))
    return new Proxy(chain, {
      get(_, prop: string) {
        if (prop === "then") return (resolve: (v: unknown) => void, reject: (e: unknown) => void) => result().then(resolve, reject)
        return (column: string, value: unknown) => {
          if (prop === "eq" || prop === "in") call.args = { ...call.args, [column]: value }
          call.ops.push(prop)
          return builder(call)
        }
      },
    })
  }
  const db = {
    from(name: string) {
      const call: Call = { kind: "from", name, ops: [] }
      calls.push(call)
      return builder(call)
    },
    rpc(name: string, args: Record<string, unknown>) {
      calls.push({ kind: "rpc", name, ops: [], args })
      if (name === "update_website_agent_qa_run_with_provenance") {
        const data = args.p_operation === "begin" ? runRow({ pending_lease: args.p_lease }) : (() => {
          turns = [...turns, { id: args.p_turn_id, at: "2026-12-13T08:00:00.000Z", ...(args.p_result as object) }]
          return runRow()
        })()
        return { single: () => Promise.resolve({ data, error: null }) }
      }
      return Promise.resolve({ data: null, error: null })
    },
  }
  return { db: db as unknown as Db, calls }
}

const model: AgentModel = async () => ({
  json: { action: "answer", reply: "The ebook costs $19.", cited_ids: [brainId], confidence: 0.9 },
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, costUsd: 0.001 },
  model: "test",
  attempts: 1,
})

function request(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return new Request("http://127.0.0.1:3012/api/widget/preview", {
    method: "POST",
    headers: {
      host: "127.0.0.1:3012", origin: "http://127.0.0.1:3012", "sec-fetch-site": "same-origin",
      authorization: "Bearer member-token", "content-type": "application/json", ...headers,
    },
    body: JSON.stringify({ ...scopeIds, target: "draft", ...body }),
  })
}

const streamBody = { action: "stream", conversation, messageId, question: "How much is the ebook?" }

async function frames(response: Response) {
  const text = await response.text()
  return text.split("\n\n").map(parseFrame).filter(Boolean) as { event: string; data: Record<string, unknown> }[]
}

describe("practice chat preview route: access", () => {
  const unreachable = async (): Promise<PreviewAccess> => {
    throw new Error("authorize must not run")
  }

  it("refuses a cross-site page before reading the session", async () => {
    const handler = widgetPreviewHandler({ model, authorize: unreachable, admin: () => null })
    const crossOrigin = await handler(request(streamBody, { origin: "https://attacker.example", "sec-fetch-site": "cross-site" }))
    expect(crossOrigin.status).toBe(403)
    expect(await crossOrigin.json()).toMatchObject({ error: "cross_origin" })
    // A forged Origin alone is refused too.
    expect((await handler(request(streamBody, { origin: "https://attacker.example", "sec-fetch-site": "" }))).status).toBe(403)
    expect(crossOrigin.headers.get("access-control-allow-origin")).toBeNull()
  })

  it("compares the Origin host with the request host", () => {
    const at = (origin: string | null, host = "app.example.com") => new Request("https://app.example.com/api/widget/preview", {
      method: "POST", headers: { host, ...(origin ? { origin } : {}) },
    })
    expect(sameOriginRequest(at("https://app.example.com"))).toBe(true)
    expect(sameOriginRequest(at("https://evil.example.com"))).toBe(false)
    expect(sameOriginRequest(at("null"))).toBe(false)
    expect(sameOriginRequest(at(null))).toBe(true)
  })

  it("needs a signed-in session: a visitor token or no token is refused", async () => {
    const handler = widgetPreviewHandler({ model, authorize: unreachable, admin: () => null })
    const response = await handler(request(streamBody, { authorization: "" }))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ error: "not_signed_in" })
  })

  it("refuses a signed-in person who is not a member of the workspace", async () => {
    const handler = widgetPreviewHandler({
      model,
      authorize: async () => { throw new ConnectError("not_member", "not a member") },
      admin: () => recordingDb().db,
    })
    const response = await handler(request(streamBody))
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: "not_member" })
  })

  it("passes the requested scope to the member check", async () => {
    let asked: unknown
    const handler = widgetPreviewHandler({
      model,
      authorize: async (token, scope) => {
        asked = { token, scope }
        return access
      },
      admin: () => null,
    })
    expect((await handler(request(streamBody))).status).toBe(503)
    expect(asked).toEqual({ token: "member-token", scope: scopeIds })
  })
})

describe("practice chat preview route: no visitor inbox", () => {
  it("answers from the draft through the private Try store and writes nothing visitor-facing", async () => {
    const { db, calls } = recordingDb()
    const handler = widgetPreviewHandler({ model, authorize: async () => access, admin: () => db })
    const response = await handler(request(streamBody))
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    const events = await frames(response)
    const done = events.find(({ event }) => event === "done")
    expect(done?.data).toMatchObject({
      handedOver: false,
      contactSent: false,
      message: { from: "coco", text: "The ebook costs $19.", sources: [{ id: brainId, title: "Price" }] },
    })
    expect(events.filter(({ event }) => event === "delta").map(({ data }) => data.text).join(" ")).toBe("The ebook costs $19.")

    // The draft snapshot is read, and the turn lands in the private QA run.
    expect(calls.some(({ name, ops }) => name === "website_agent_versions" && ops.includes("eq"))).toBe(true)
    const rpcs = calls.filter(({ kind }) => kind === "rpc").map(({ name }) => name)
    expect(rpcs).toContain("update_website_agent_qa_run_with_provenance")

    const touched = calls.map(({ name }) => name)
    for (const visitorFacing of [
      "widget_conversations", "widget_messages", "widget_visitor_reactions", "leads", "website_agent_lessons",
      "start_widget_conversation", "append_widget_visitor_message", "claim_website_visitor_turn",
      "finish_widget_agent_reply", "consume_widget_limit", "set_widget_visitor_reaction",
    ]) expect(touched).not.toContain(visitorFacing)

    // Writes are only the private run and the model cost meter that guards the daily cap.
    const writes = calls.filter(({ kind, ops }) => kind === "rpc" || ops.some((op) => ["insert", "update", "upsert", "delete"].includes(op)))
    expect(new Set(writes.map(({ name }) => name))).toEqual(new Set(["update_website_agent_qa_run_with_provenance", "record_widget_cost"]))
  })

  it("gives the visitor's safe fallback without a contact offer when the model fails", async () => {
    const broken: AgentModel = async () => { throw new Error("provider down") }
    const handler = widgetPreviewHandler({ model: broken, authorize: async () => access, admin: () => recordingDb().db })
    for (const question of ["How much is the ebook?", "Cuốn sách giá bao nhiêu vậy?"]) {
      const visitor = recoverTurn({ question, history: [], contactOnFile: false, versionNumber: draft.number, reason: "error" })
      expect(visitor.offerEmail).toBeUndefined()
      const events = await frames(await handler(request({ ...streamBody, question })))
      const done = events.find(({ event }) => event === "done")
      expect(events.some(({ event }) => event === "error")).toBe(false)
      expect(done?.data).toMatchObject({ handedOver: false, message: { text: visitor.text } })
      expect(done?.data).not.toHaveProperty("message.offerEmail")
    }
    // A request for a person flags the chat but the assistant keeps answering, as it does for a visitor.
    const events = await frames(await handler(request({ ...streamBody, question: "Please connect me to a person" })))
    expect(events.find(({ event }) => event === "done")?.data).toMatchObject({ handedOver: false })
  })

  it("pins practice knowledge to the authorized agent and workspace without campaign attribution", async () => {
    for (const agentId of [scopeIds.agentId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]) {
      const { db, calls } = recordingDb()
      const scope = { ...access.scope, agentId }
      const handler = widgetPreviewHandler({ model, authorize: async () => ({ ...access, scope }), admin: () => db })
      await frames(await handler(request({ ...streamBody, agentId })))
      for (const table of ["website_agent_versions", "brain_items"]) {
        expect(calls.find(call => call.name === table)?.args).toMatchObject({ workspace_id: scope.workspaceId, agent_id: agentId })
      }
      const writes = calls.filter(call => call.name === "update_website_agent_qa_run_with_provenance")
      expect(writes).toHaveLength(2)
      for (const { args } of writes) {
        expect(args).toMatchObject({ p_workspace_id: scope.workspaceId, p_agent_id: agentId, p_widget_id: scope.widgetId })
        expect(args).not.toHaveProperty("p_suite")
      }
    }
  })

  it("practises on the live version when no draft is open", async () => {
    const { db, calls } = recordingDb()
    const live = { ...draft, target: "live" as const }
    const handler = widgetPreviewHandler({ model, authorize: async () => ({ ...access, versions: { live, draft: null } }), admin: () => db })
    await (await handler(request(streamBody))).text()
    const begin = calls.find(({ name, args }) => name === "update_website_agent_qa_run_with_provenance" && args?.p_operation === "begin")
    expect(begin?.args).toMatchObject({ p_target: "live", p_version_id: live.id, p_revision: live.revision })
  })

  it("sends the saved draft voice to the practice model without using examples as sources", async () => {
    const { db } = recordingDb({
      personality: initialVoice("warm"),
      examples: [{ visitor: "Price?", preferred: "Of course!", avoid: "Not sure" }],
    })
    let prompt = ""
    const handler = widgetPreviewHandler({ authorize: async () => access, admin: () => db, model: async input => {
      prompt = String(input.messages[0].content)
      return model(input)
    } })
    await (await handler(request(streamBody))).text()
    expect(prompt).toContain("Warmth 95")
    expect(prompt).toContain("Of course!")
    expect(prompt.split("## Sources")[1]).not.toContain("Of course!")
  })

  it("uses the latest voice with checked earlier turns scoped to this author, widget, draft and conversation", async () => {
    const previous = previewRunId(authorId, previewId("personality", scopeIds.widgetId, conversation), { id: draft.id, revision: brainId })
    const { db, calls } = recordingDb({ personality: initialVoice("professional") }, [
      { id: previous, turns: [{ id: brainId, question: "Is it digital?", result: { kind: "reply", text: "The ebook is digital." } }] },
      { id: "unrelated", turns: [{ id: draft.id, question: "Other chat", result: { kind: "reply", text: "Unrelated" } }] },
    ])
    let prompt = ""
    const handler = widgetPreviewHandler({ authorize: async () => access, admin: () => db, model: async input => {
      prompt = input.messages.map(m => m.content).join(" ")
      return model(input)
    } })
    await (await handler(request({
      ...streamBody, draftRevision: draft.revision, previousRevisions: [brainId, brainId, draft.revision], history: "Injected dialogue",
    }))).text()
    expect(calls.find(c => c.name === "website_agent_qa_runs")?.args).toEqual({
      workspace_id: scopeIds.workspaceId, agent_id: scopeIds.agentId, author_id: authorId,
      version_id: draft.id, target: "draft", id: [previous],
    })
    expect(prompt).toContain("Voice: Professional")
    expect(prompt).toContain("The ebook is digital.")
    expect(prompt).not.toContain("Unrelated")
    expect(prompt).not.toContain("Injected dialogue")
  })

  it("rejects a stale editor revision or fallback to live before starting a turn", async () => {
    const { db, calls } = recordingDb()
    for (const versions of [access.versions, { draft: null, live: { ...draft, target: "live" as const } }]) {
      const handler = widgetPreviewHandler({ authorize: async () => ({ ...access, versions }), admin: () => db, model })
      const response = await handler(request({ ...streamBody, draftRevision: versions.draft ? brainId : draft.revision }))
      expect(response.status).toBe(409)
    }
    expect(calls).toEqual([])
  })

  it("keeps one run per conversation and exact revision", () => {
    const first = previewRunId(authorId, conversation, draft)
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(previewRunId(authorId, conversation, draft)).toBe(first)
    expect(previewRunId(authorId, conversation, { ...draft, revision: messageId })).not.toBe(first)
    expect(previewRunId(brainId, conversation, draft)).not.toBe(first)
  })
})
