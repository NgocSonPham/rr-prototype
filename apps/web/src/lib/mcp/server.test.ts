// Run the four tools through the official MCP SDK client, over the SDK's
// in-memory transport. This is the acceptance test's "SDK client lists the
// tools and calls each one" without needing Supabase.

import { describe, expect, it } from "vitest"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { McpToolError } from "./errors"
import { createWebsiteAgentServer } from "./server"
import type { McpStore } from "./store"
import { cloneSnapshot, diffSnapshots, emptySnapshot, putBrainId, putSkill, removeBrainIds } from "./snapshot"
import type {
  AgentDetail,
  AgentSummary,
  BrainIndexEntry,
  CallLogEntry,
  DraftStatus,
  Principal,
  Snapshot,
  SyncInput,
  SyncResult,
  VersionDetail,
} from "./types"

const NOW = new Date("2026-12-11T10:00:00Z")
const agent = { id: "11111111-1111-4111-8111-111111111111", name: "Consultant [Client]", persona: "Live voice" }
const liveItem = "22222222-2222-4222-8222-222222222222"

function memoryStore(): McpStore & { calls: CallLogEntry[]; recentWrites: number } {
  const live: VersionDetail = {
    version_id: "v1",
    revision: "v1-r1",
    number: 1,
    source: "rr",
    updated_at: NOW.toISOString(),
    published_at: NOW.toISOString(),
    snapshot: { persona: "Live voice", skills: [{ name: "pricing", markdown: "# Pricing" }], brain_item_ids: [liveItem] },
  }
  let draft: VersionDetail | null = null
  let sequence = 0
  const brain: BrainIndexEntry[] = [
    {
      id: liveItem,
      title: "Pricing facts",
      kind: "fact",
      status: "active",
      tags: [],
      asks: [],
      summary: "Plans start at $19.",
      updated_at: NOW.toISOString(),
      in_live: true,
      in_draft: false,
    },
  ]
  const calls: CallLogEntry[] = []
  const store: McpStore & { calls: CallLogEntry[]; recentWrites: number } = {
    calls,
    recentWrites: 0,
    async listAgents(): Promise<AgentSummary[]> {
      return [
        {
          id: agent.id,
          name: agent.name,
          updated_at: NOW.toISOString(),
          live: { version_id: live.version_id, number: live.number, published_at: live.published_at },
          draft: draft
            ? { version_id: draft.version_id, number: draft.number, updated_at: draft.updated_at, source: draft.source }
            : null,
        },
      ]
    },
    async getAgent(): Promise<AgentDetail> {
      return {
        agent,
        live,
        draft,
        brain: brain.map((item) => ({ ...item, in_draft: Boolean(draft?.snapshot.brain_item_ids.includes(item.id)) })),
      }
    },
    async getDraftStatus(): Promise<DraftStatus> {
      const changes = draft ? diffSnapshots(live.snapshot, draft.snapshot) : null
      return {
        agent: { id: agent.id, name: agent.name },
        live: { version_id: live.version_id, number: live.number, published_at: live.published_at },
        draft: draft
          ? { version_id: draft.version_id, number: draft.number, source: draft.source, updated_at: draft.updated_at }
          : null,
        changes,
        brain_titles: {},
      }
    },
    async syncAgent(principal: Principal, input: SyncInput): Promise<SyncResult> {
      const snapshot: Snapshot = cloneSnapshot(draft?.snapshot ?? live.snapshot ?? emptySnapshot(agent.persona))
      if (input.persona !== undefined) snapshot.persona = input.persona
      for (const skill of input.skills ?? []) putSkill(snapshot, skill)
      for (const item of input.brain_items ?? []) {
        const id = item.id ?? `33333333-3333-4333-8333-${String(++sequence).padStart(12, "0")}`
        putBrainId(snapshot, id, item.id)
        brain.push({
          id,
          title: item.title,
          kind: item.kind ?? "fact",
          status: "active",
          tags: item.tags ?? [],
          asks: item.asks ?? [],
          summary: item.body,
          updated_at: NOW.toISOString(),
          in_live: false,
          in_draft: true,
        })
      }
      removeBrainIds(snapshot, input.remove_item_ids ?? [])
      const created = !draft
      draft = {
        version_id: created ? "v2" : draft!.version_id,
        revision: `revision-${sequence}`,
        number: created ? 2 : draft!.number,
        source: `mcp:${principal.tokenName}`,
        updated_at: NOW.toISOString(),
        published_at: null,
        snapshot,
      }
      return {
        agent: { id: agent.id, name: agent.name },
        version_id: draft.version_id,
        version: draft.number,
        state: "draft",
        created,
        source: draft.source,
        skills: snapshot.skills.map((skill) => skill.name),
        brain_item_ids: snapshot.brain_item_ids,
        changes: {
          persona_changed: snapshot.persona !== live.snapshot.persona,
          skills_added: [],
          skills_removed: [],
          skills_changed: [],
          brain_added: [],
          brain_changed: [],
          brain_removed: [],
        },
        warnings: [],
      }
    },
    async countRecentWrites() {
      return store.recentWrites
    },
    async logCall(entry) {
      calls.push(entry)
    },
  }
  return store
}

const principal: Principal = {
  tokenId: "token-1",
  tokenName: "Grok Bot",
  workspaceId: "ws-1",
  agentId: null,
}

async function connect(store: McpStore, who: Principal = principal, recentWrites?: number) {
  if (recentWrites !== undefined && "recentWrites" in store) {
    ;(store as McpStore & { recentWrites: number }).recentWrites = recentWrites
  }
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const server = createWebsiteAgentServer(who, { store, now: () => NOW })
  await server.connect(serverTransport)
  const client = new Client({ name: "mcp-test", version: "1.0.0" })
  await client.connect(clientTransport)
  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

function text(result: { content: unknown }): string {
  const content = result.content as { type: string; text?: string }[]
  return content[0]?.text ?? ""
}

function json(result: { content: unknown }): unknown {
  return JSON.parse(text(result))
}

describe("website-agent MCP server", () => {
  it("lists the four tools with read-only annotations where they apply", async () => {
    const store = memoryStore()
    const { client, close } = await connect(store)
    try {
      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual(["get_agent", "get_draft_status", "list_agents", "sync_agent"])
      const readonly = tools.filter((tool) => tool.annotations?.readOnlyHint).map((tool) => tool.name).sort()
      expect(readonly).toEqual(["get_agent", "get_draft_status", "list_agents"])
    } finally {
      await close()
    }
  })

  it("calls every tool and writes a draft without changing live", async () => {
    const store = memoryStore()
    const { client, close } = await connect(store)
    try {
      const listed = (await client.callTool({ name: "list_agents", arguments: {} })) as { content: unknown }
      expect(json(listed)).toEqual([
        expect.objectContaining({ id: agent.id, live: expect.objectContaining({ number: 1 }), draft: null }),
      ])

      const detail = (await client.callTool({ name: "get_agent", arguments: {} })) as { content: unknown }
      expect(json(detail)).toEqual(
        expect.objectContaining({
          agent: expect.objectContaining({ name: agent.name }),
          live: expect.objectContaining({ number: 1 }),
          draft: null,
        }),
      )

      const before = (await client.callTool({ name: "get_draft_status", arguments: {} })) as { content: unknown }
      expect(json(before)).toEqual(expect.objectContaining({ draft: null, changes: null }))

      const synced = (await client.callTool({
        name: "sync_agent",
        arguments: {
          persona: "Draft voice",
          skills: [{ name: "hours", markdown: "---\nname: hours\n---\nOpen 9–5." }],
          brain_items: [{ title: "Opening hours", body: "Open Sundays." }],
          remove_item_ids: [liveItem],
        },
      })) as { content: unknown; isError?: boolean }
      expect(synced.isError).toBeFalsy()
      const sync = json(synced) as { version: number; created: boolean; skills: string[]; brain_item_ids: string[] }
      expect(sync).toEqual(
        expect.objectContaining({ version: 2, created: true, skills: expect.arrayContaining(["pricing", "hours"]) }),
      )
      expect(sync.brain_item_ids).not.toContain(liveItem)
      expect(sync.brain_item_ids).toHaveLength(1)

      const after = (await client.callTool({ name: "get_draft_status", arguments: {} })) as { content: unknown }
      expect(json(after)).toEqual(
        expect.objectContaining({
          draft: expect.objectContaining({ number: 2 }),
          changes: expect.objectContaining({
            persona_changed: true,
            skills_added: ["hours"],
            brain_added: sync.brain_item_ids,
            brain_removed: [liveItem],
          }),
        }),
      )

      const listedAgain = (await client.callTool({ name: "list_agents", arguments: {} })) as { content: unknown }
      expect(json(listedAgain)).toEqual([expect.objectContaining({ draft: expect.objectContaining({ number: 2 }) })])

      expect(store.calls.map((call) => `${call.tool}:${call.status}`)).toEqual([
        "list_agents:ok",
        "get_agent:ok",
        "get_draft_status:ok",
        "sync_agent:ok",
        "get_draft_status:ok",
        "list_agents:ok",
      ])
      expect(store.calls[3].agentId).toBe(agent.id)
      expect(store.calls[3].request).toMatchObject({ persona: "Draft voice" })
    } finally {
      await close()
    }
  })

  it("refuses to write over the per-token rate limit", async () => {
    const store = memoryStore()
    const { client, close } = await connect(store, principal, 60)
    try {
      const result = (await client.callTool({ name: "sync_agent", arguments: { persona: "x" } })) as {
        content: unknown
        isError?: boolean
      }
      expect(result.isError).toBe(true)
      expect(text(result)).toContain("rate_limited")
      expect(store.calls.at(-1)).toMatchObject({ tool: "sync_agent", status: "denied" })
    } finally {
      await close()
    }
  })

  it("marks a scoped-token refusal as denied", async () => {
    const store = memoryStore()
    const scoped = { ...principal, agentId: "99999999-9999-4999-8999-999999999999" }
    const refusing: McpStore = {
      ...store,
      async getAgent() {
        throw new McpToolError("agent_out_of_scope", "this token is not allowed to use that agent", true)
      },
    }
    const { client, close } = await connect(refusing, scoped)
    try {
      const result = (await client.callTool({ name: "get_agent", arguments: {} })) as { content: unknown; isError?: boolean }
      expect(result.isError).toBe(true)
      expect(text(result)).toContain("agent_out_of_scope")
      expect(store.calls.at(-1)).toMatchObject({ tool: "get_agent", status: "denied" })
    } finally {
      await close()
    }
  })
})
