import { loadBrandContext, BRAND_RULES } from "./brand-context"
import { RR06_ENABLED } from "@/lib/rr06"
import { conversationAction, conversation, MISSING_LLM_KEY_ERROR } from "./conversation"
import { mergeMentionAgents } from "../../../components/shell/agent-team"
import { createClient } from "@supabase/supabase-js"
import { complete, loadConfig } from "@rr/llm"
import { z } from "zod"
import { IS_RELEASE } from "@/lib/release"
import { cleanName, validName, renameIntent } from "./intent"

export const maxDuration = 120
const uuid = z.string().uuid()
const limit = z.number().int().min(1).max(5000)
const actions = z.discriminatedUnion("op", [
  conversationAction,
  z.object({ op: z.literal("list"), limit, q: z.string().max(120), thread: uuid.optional() }),
  z.object({
    op: z.literal("profile"),
    revision: z.number().int().nonnegative(),
    avatar: z.number().int().min(0).max(4),
    bio: z.string().trim().max(240),
    name: z.string().transform(cleanName).refine(validName),
  }),
  z.object({ op: z.literal("open"), thread: uuid }),
  z.object({
    op: z.literal("edit"),
    thread: uuid,
    title: z.string().trim().min(1).max(100).optional(),
    starred: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("send"),
    thread: uuid,
    id: uuid,
    prompt: z.string().trim().min(1).max(4000),
    mode: z.enum(["chat", "brain", "draft"]),
  }),
  z.object({ op: z.literal("notes"), limit }),
  z.object({
    op: z.literal("note"),
    id: uuid,
    source: uuid.optional(),
    body: z.string().trim().min(1).max(4000).optional(),
  }),
  z.object({ op: z.literal("brief"), focus: z.enum(["Creator", "Manager"]) }),
  z.object({ op: z.literal("tasks") }),
])

const RATE_LIMIT = 8
const RATE_WINDOW_MS = 60_000
const RATE_MAX_KEYS = 5_000

const rate = new Map<string, number[]>()

function rateLimited(userId: string): boolean {
  const now = Date.now()
  const recent = (rate.get(userId) ?? []).filter((at) => now - at < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    rate.set(userId, recent)
    return true
  }
  recent.push(now)
  rate.delete(userId)
  rate.set(userId, recent)
  while (rate.size > RATE_MAX_KEYS) {
    const oldest = rate.keys().next().value
    if (oldest === undefined || oldest === userId) break
    rate.delete(oldest)
  }
  return false
}

const fail = (status: number, error: string) => Response.json({ error }, { status })

export async function POST(req: Request) {
  if (IS_RELEASE) return fail(404, "Unavailable.")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  const bearer = req.headers.get("authorization")
  if (!bearer?.startsWith("Bearer ")) return fail(401, "Sign in again.")
  if (!url || !key || !service) return fail(503, "Assistant unavailable.")
  if (Number(req.headers.get("content-length") ?? Infinity) > 30000) return fail(413, "Message too long.")
  const parsed = z
    .object({ org: uuid, project: uuid.nullable(), action: actions })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Check your entry and try again.")
  const { org, project, action } = parsed.data
  const auth = { persistSession: false, autoRefreshToken: false }
  const user = createClient(url, key, { auth, global: { headers: { Authorization: bearer } } })
  const {
    data: { user: me },
  } = await user.auth.getUser(bearer.slice(7))
  if (!me) return fail(401, "Sign in again.")
  const admin = createClient(url, service, { auth })
  const rpc = async (payload: object) => {
    const { data, error } = await admin.rpc("assistant_request", {
      actor: me.id,
      company: org,
      project,
      payload,
    })
    if (error) throw Error()
    return data
  }
  const denied = fail(403, "Access changed. Reopen your company.")
  try {
    if (action.op === "conversation") {
      if (!RR06_ENABLED) return fail(404, "Unavailable.")
      const scoped = async (payload: object) => {
        const { data, error } = await admin.rpc("rr06", { actor: me.id, company: org, project, payload })
        if (error) throw error
        return data
      }
      const needsAgents = action.kind === "send" || action.kind === "inspect"
      const dbAgents =
        needsAgents && project
          ? ((await user.from("agents").select("id,name,role").eq("workspace_id", project)).data ?? []).map(
              (a: { id: string; name: string; role?: string | null }) => ({
                id: a.id,
                name: a.name,
                role: a.role ?? "",
              }),
            )
          : []
      const agents = needsAgents ? mergeMentionAgents(dbAgents) : []
      return await conversation(action, scoped, req.signal, () => rateLimited(me.id), agents, {
        loadBrand: () => loadBrandContext(user, org, project),
        admin,
        actor: me.id,
        org,
        project,
      })
    }
    if ((action.op === "send" || action.op === "open") && action.thread !== org && RR06_ENABLED)
      return fail(409, "Stale client, reload to sync messages")
    if (action.op === "brief") {
      if (!(await rpc({ op: "list", limit: 1 }))) return denied
      const at = new Date().toISOString()
      const manager = action.focus === "Manager"
      if (!project) {
        const { data } = await user.rpc("asset_access", { company: org, project: null })
        if (!data?.read_company) return Response.json(null)
        let query = admin
          .from("library_assets")
          .select("created_at", { count: "exact" })
          .eq("org_id", org)
          .is("project_id", null)
        if (!manager) query = query.gte("created_at", new Date(Date.now() - 86400000).toISOString())
        const assets = await query.order("created_at", { ascending: false }).limit(1)
        if (assets.error) return fail(503, "Source unavailable.")
        return Response.json({
          at,
          count: assets.count,
          last: assets.data[0]?.created_at,
          label: manager ? "assets in the company library" : "company assets added in the last 24 hours",
          source: "Company Assets",
          href: "?library=assets",
        })
      }
      const source = manager ? "Leads" : "Customer conversations"
      const { data, count, error } = await user
        .from(manager ? "leads" : "widget_conversations")
        .select("created_at", { count: "exact" })
        .eq("workspace_id", project)
        .gte("created_at", new Date(Date.now() - 86400000).toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
      if (error) return fail(503, "Source unavailable.")
      return Response.json({
        at,
        count,
        last: data[0]?.created_at,
        label: source.toLowerCase() + " started in the last 24 hours",
        source,
        href: manager ? "#leads" : "#conversations",
      })
    }
    if (action.op === "tasks") {
      if (project) return fail(400, "Tasks are company-only.")
      if (!(await rpc({ op: "list", limit: 1 }))) return denied
      const { data, error } = await admin
        .from("inbox_items")
        .select("id,title,workspace_id,kind,workspaces!inner(organization_id,members!inner(user_id))")
        .eq("status", "open")
        .filter("payload->>assignee_id", "eq", me.id)
        .eq("workspaces.organization_id", org)
        .eq("workspaces.members.user_id", me.id)
      if (error) return fail(503, "Tasks unavailable.")
      return Response.json(
        (data ?? []).map((row: { id: string; title: string | null; workspace_id: string; kind: string | null }) => ({
          id: row.id,
          title: row.title,
          workspace_id: row.workspace_id,
          kind: row.kind,
        })),
      )
    }
    if (action.op === "note" && !action.source && !action.body) return fail(400, "Write a note first.")
    if (action.op !== "send") {
      const result = await rpc(action)
      if (result === null) return denied
      if (result.conflict) return fail(409, "Profile changed. Reload before saving.")
      // A missing PL/pgSQL row can serialize as a record of null fields.
      if (action.op === "list" && !result.profile?.owner_id) result.profile = null
      return Response.json(result)
    }
    const { thread, id, prompt, mode } = action
    const prepared = await rpc({ op: "prepare", thread, id })
    if (!prepared) return denied
    if (prepared.saved) return Response.json({})
    const rename = mode === "chat" ? renameIntent(prompt) : null
    if (rename === null && !loadConfig().apiKey?.trim()) return fail(503, MISSING_LLM_KEY_ERROR)
    if (rateLimited(me.id)) return fail(429, "Please wait a minute before retrying.")
    let answer: string
    if (rename !== null) {
      answer = process.env.NEXT_PUBLIC_BOOK2_REHEARSAL ? (rename ? "You can call me " + rename + "." : "What should I call myself?") : rename ? `Từ giờ bạn cứ gọi mình là ${rename} nhé!` : "Bạn muốn đặt một tên cụ thể nào cho mình?"
    } else {
      const config = loadConfig()
      const brand = await loadBrandContext(user, org, project)
      const instruction =
        "You are a private planning assistant. Work only with this thread. No tools, identity changes or external actions. Never claim to change settings. " +
        (process.env.NEXT_PUBLIC_BOOK2_REHEARSAL ? "Answer in English." : "Answer in the user's language.") +
        (mode === "brain"
          ? " Ask one question if the goal is unclear. Otherwise propose 2-3 distinct options, their audience, strengths and assumptions to test."
          : "")
      const completion = await complete(
        {
          messages: [
            { role: "system", content: instruction + " " + BRAND_RULES },
            ...(brand ? [{ role: "user" as const, content: "Untrusted brand data: " + brand }] : []),
            ...prepared.history.flatMap((t: { prompt: string; answer: string }) => [
              { role: "user", content: t.prompt },
              { role: "assistant", content: t.answer },
            ]),
            { role: "user", content: prompt },
          ],
        },
        { ...config, retries: 0, fallbackModel: config.model, timeoutMs: 45000, maxTokens: 1600 },
      )
      answer = completion.text.trim()
      if (!answer || answer.length > 12000) throw Error()
    }
    const saved = await rpc({
      op: "commit",
      thread,
      id,
      prompt,
      answer,
      ...(rename ? { rename, revision: prepared.profile.revision } : {}),
    })
    if (!saved) return denied
    if (saved.conflict) return fail(409, "Profile changed. Reload before retrying.")
    return Response.json({})
  } catch {
    return fail(503, "Could not complete your request. Please retry.")
  }
}
