// The website-agent MCP server exposed at /api/mcp. Four tools, matching the
// issue: list_agents and get_agent read; get_draft_status summarises the open
// draft; sync_agent writes a draft. Nothing here can publish: `live_version_id`
// and published rows are never touched, and the app asks a person to publish.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { McpToolError } from "./errors"
import { capForLog, MAX_WRITES_PER_MINUTE, overWriteLimit, writeWindowStart } from "./limits"
import type { McpStore } from "./store"
import type { Principal } from "./types"

export const SERVER_NAME = "revenues-rocket-website-agents"
export const SERVER_VERSION = "0.1.0"

const INSTRUCTIONS = `Revenues Rocket website agents. Use list_agents to see the agents this token may use, then get_agent for one agent's persona, skills and brain index. sync_agent pushes changes into the agent's draft version; get_draft_status summarises what changed.
Nothing here can publish. A draft is reviewed and published by a person in the Revenues Rocket app (Website agents › Versions). Never claim a change is live.`

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean }

function ok(value: unknown): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] }
}

export type McpDeps = {
  store: McpStore
  /** Inject the clock in tests. */
  now?: () => Date
}

export function createWebsiteAgentServer(principal: Principal, deps: McpDeps): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS })
  const now = () => deps.now?.() ?? new Date()

  const call = async (
    tool: string,
    request: unknown,
    work: () => Promise<unknown>,
    agentIdOf: (value: unknown) => string | null = () => null,
  ): Promise<ToolResult> => {
    const started = Date.now()
    try {
      const value = await work()
      await log(deps, {
        principal,
        tool,
        status: "ok",
        request: capForLog(request),
        response: capForLog(value),
        durationMs: Date.now() - started,
        agentId: agentIdOf(value),
      })
      return ok(value)
    } catch (error) {
      const toolError =
        error instanceof McpToolError ? error : new McpToolError("error", error instanceof Error ? error.message : String(error))
      await log(deps, {
        principal,
        tool,
        status: toolError.denied ? "denied" : "error",
        request: capForLog(request),
        error: toolError.message,
        durationMs: Date.now() - started,
        agentId: null,
      })
      return { content: [{ type: "text", text: `${toolError.code}: ${toolError.message}` }], isError: true }
    }
  }

  const agentRef = z.string().optional().describe("Agent id or exact name; optional when the token is scoped to one agent")
  const agentId = (value: unknown): string | null => {
    if (!value || typeof value !== "object") return null
    const agent = (value as { agent?: { id?: unknown } }).agent
    return agent && typeof agent.id === "string" ? agent.id : null
  }

  server.registerTool(
    "list_agents",
    {
      title: "List website agents",
      description: "The website agents this token can use, with the live version and any open draft.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => call("list_agents", {}, () => deps.store.listAgents(principal)),
  )

  server.registerTool(
    "get_agent",
    {
      title: "Get a website agent",
      description:
        "One agent: persona, skills, the brain index (item ids and summaries), the live version and the open draft (both with their snapshots).",
      inputSchema: { agent: agentRef },
      annotations: { readOnlyHint: true },
    },
    ({ agent }) => call("get_agent", { agent }, () => deps.store.getAgent(principal, agent), agentId),
  )

  server.registerTool(
    "get_draft_status",
    {
      title: "Get the draft status",
      description:
        "The open draft compared with the live version: whether the persona changed, which skills were added/removed/edited and which brain item ids were added/removed. Read-only.",
      inputSchema: { agent: agentRef },
      annotations: { readOnlyHint: true },
    },
    ({ agent }) => call("get_draft_status", { agent }, () => deps.store.getDraftStatus(principal, agent), agentId),
  )

  server.registerTool(
    "sync_agent",
    {
      title: "Sync agent changes into a draft",
      description:
        "Push persona, skills (Markdown, optional frontmatter) and brain items (Markdown + frontmatter) into the agent's open draft, and remove brain item ids from it. Creates or updates the draft only: the live version is never changed and this cannot publish. Prompt-injection patterns are reported as warnings.",
      inputSchema: {
        agent: agentRef,
        persona: z.string().optional().describe("Full persona text (max 20,000 characters)"),
        skills: z
          .array(z.object({ name: z.string().describe("Skill name, unique per agent"), markdown: z.string().describe("SKILL.md content") }))
          .optional(),
        brain_items: z
          .array(
            z.object({
              id: z.string().optional().describe("Existing brain item id to update; omit to add a new item"),
              title: z.string(),
              body: z.string().describe("Markdown, optional frontmatter"),
              kind: z
                .enum(["fact", "policy", "faq", "product", "brand", "lesson", "instruction", "complaint"])
                .optional(),
              tags: z.array(z.string()).optional(),
              asks: z.array(z.string()).optional().describe("Visitor questions this item should answer"),
            }),
          )
          .optional(),
        remove_item_ids: z.array(z.string()).optional().describe("Brain item ids to remove from the draft (the live version keeps them)"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (input) =>
      call(
        "sync_agent",
        input,
        async () => {
          const windowStart = writeWindowStart(now())
          const recent = await deps.store.countRecentWrites(principal, windowStart)
          if (overWriteLimit(recent)) {
            throw new McpToolError(
              "rate_limited",
              `more than ${MAX_WRITES_PER_MINUTE} writes in a minute for this token; wait and retry`,
              true,
            )
          }
          return deps.store.syncAgent(principal, input)
        },
        agentId,
      ),
  )

  return server
}

async function log(deps: McpDeps, entry: Parameters<McpStore["logCall"]>[0]): Promise<void> {
  try {
    await deps.store.logCall(entry)
  } catch (error) {
    console.error(`[mcp] failed to log ${entry.tool}: ${error instanceof Error ? error.message : String(error)}`)
  }
}