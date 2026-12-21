// Local Supabase system test for Create campaign (#9): a double click must
// create exactly one campaign, link the chat, post the RunningCard line once
// and hand Chief's plan to the orchestrator. The worker's own orchestrator loop
// then handles `plan_start`, writes the eight tasks and starts T1/T2/T8.
// Skipped by default (and in CI): run it against a running local Supabase with
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     pnpm --filter @rr/web test campaigns.system
//
// It uses the same plan body the PlanCard sends and a throwaway workspace.
// `SUPABASE_DB_URL` may point the orchestrator loop at the local database (the
// worker's default is the local Supabase on port 59522).

import { spawnSync } from "node:child_process"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient } from "@supabase/supabase-js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { planForCreation } from "./campaigns"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
const dbUrl = process.env.SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:59522/postgres"

const WS = "aaaaaaaa-1111-4111-8111-11111111111e"
const CHAT = "77777777-7777-4777-8777-7777777777e1"
const EMPTY_CHAT = "77777777-7777-4777-8777-7777777777e2"
const QUEUE = "orchestrator_turns"

type CreateReply = {
  status?: string
  campaign_id?: string
  campaign_name?: string
  tasks?: number
  queued?: number
  message?: string
}

type CreateCampaign = (
  fn: "create_campaign_from_plan",
  args: { p_chat_id: string; p_plan: Record<string, unknown> },
) => Promise<{ data: CreateReply | null; error: { message: string } | null }>

/** Run a short piece of worker TypeScript against the local database. */
function workerExec(code: string, timeout = 60_000): { status: number | null; output: string } {
  const result = spawnSync("pnpm", ["--filter", "@rr/worker", "exec", "tsx", "-e", code], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      SUPABASE_DB_URL: dbUrl,
      ORCHESTRATOR_QUEUE: QUEUE,
      LLM_ADAPTER: "fake",
    },
    encoding: "utf8",
    timeout,
  })
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` }
}

/** Drop leftover jobs so the loop below handles exactly this test's plan_start. */
function purgeOrchestratorQueue(): void {
  const result = workerExec(`
import postgres from "postgres"
const sql = postgres(process.env.SUPABASE_DB_URL, { max: 1, onnotice: () => {} })
;(async () => {
  await sql\`select pgmq.create('${QUEUE}')\`.catch(() => {})
  await sql\`select pgmq.purge_queue('${QUEUE}')\`
  await sql.end({ timeout: 5 })
})().then(() => process.exit(0), (error) => { console.error(error); process.exit(1) })
`)
  expect(result.status, result.output).toBe(0)
}

/** Run the worker's orchestrator loop once: one queue message, then exit. */
function runOrchestratorOnce(): void {
  const result = spawnSync("pnpm", ["--filter", "@rr/worker", "orchestrator"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      SUPABASE_DB_URL: dbUrl,
      ORCHESTRATOR_QUEUE: QUEUE,
      ORCHESTRATOR_ONCE: "1",
      LLM_ADAPTER: "fake",
    },
    encoding: "utf8",
    timeout: 60_000,
  })
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`
  expect(result.status, output).toBe(0)
  expect(output).toContain("type=plan_start")
  console.log(output.trim())
}

describe.skipIf(!RUN || !url || !key)("create campaign (local Supabase system test)", () => {
  let client!: SupabaseClient<Database>
  const plan = planForCreation() as unknown as Record<string, unknown>

  beforeAll(async () => {
    client = createClient<Database>(url, key, { auth: { persistSession: false } })
    await client.from("workspaces").delete().eq("id", WS)
    await client.from("workspaces").upsert({ id: WS, name: "Campaign probe", slug: "campaign-probe" })
    const agents = ["scout", "ollie", "inky", "bea", "zip", "coco"].map((id) => ({
      workspace_id: WS,
      id,
      name: id[0].toUpperCase() + id.slice(1),
      role: "Crew",
    }))
    const inserted = await client.from("agents").insert(agents)
    expect(inserted.error).toBeNull()
    await client.from("chats").insert([
      { id: CHAT, workspace_id: WS, title: "Create campaign probe" },
      { id: EMPTY_CHAT, workspace_id: WS, title: "Create campaign probe (empty plan)" },
    ])
    await client.from("messages").insert([
      { workspace_id: WS, chat_id: CHAT, sender: "chief", kind: "plan", body: "Campaign proposal · needs your OK" },
      { workspace_id: WS, chat_id: EMPTY_CHAT, sender: "chief", kind: "plan", body: "Campaign proposal · needs your OK" },
    ])
    // A clean queue, so the one-message worker below cannot pick up an old job.
    purgeOrchestratorQueue()
  }, 120_000)

  afterAll(async () => {
    await client.from("workspaces").delete().eq("id", WS)
  })

  it("creates one campaign, then the orchestrator writes the eight tasks and starts T1/T2/T8", async () => {
    const rpc = client.rpc.bind(client) as unknown as CreateCampaign
    const [first, second] = await Promise.all([
      rpc("create_campaign_from_plan", { p_chat_id: CHAT, p_plan: plan }),
      rpc("create_campaign_from_plan", { p_chat_id: CHAT, p_plan: plan }),
    ])
    expect(first.error).toBeNull()
    expect(second.error).toBeNull()
    expect([first.data?.status, second.data?.status].sort()).toEqual(["already_created", "created"])

    const created = first.data?.status === "created" ? first.data : second.data
    expect(created?.tasks).toBe(8)
    expect(created?.queued).toBe(3) // T1, T2 and T8 have no dependency
    expect(created?.campaign_name).toBe("Book launch · Jan 15")

    const { data: campaigns, error: campaignError } = await client
      .from("campaigns")
      .select("*")
      .eq("workspace_id", WS)
    expect(campaignError).toBeNull()
    expect(campaigns).toHaveLength(1)
    const campaign = campaigns![0]
    expect(campaign.status).toBe("running")
    expect(campaign.phase).toBe("running")
    expect(campaign.name).toBe("Book launch · Jan 15")
    expect(campaign.plan).toMatchObject({ title: plan.title })
    expect(campaign.start_date).not.toBeNull()
    expect(campaign.end_date).not.toBeNull()

    // #139: the campaign gets its channel rows (Facebook when the plan names none),
    // exactly once even though two clicks raced, so Zip has a channel to publish on.
    const { data: channels } = await client
      .from("campaign_channels")
      .select("kind,status")
      .eq("campaign_id", campaign.id)
    expect(channels).toEqual([{ kind: "facebook", status: "live" }])

    // The RPC hands the plan to the orchestrator; it writes no tasks itself.
    const { data: beforeWorker } = await client
      .from("tasks")
      .select("code")
      .eq("campaign_id", campaign.id)
    expect(beforeWorker).toHaveLength(0)

    const { data: chat } = await client
      .from("chats")
      .select("campaign_id,is_campaign")
      .eq("id", CHAT)
      .single()
    expect(chat?.campaign_id).toBe(campaign.id)
    expect(chat?.is_campaign).toBe(true)

    const { data: messages } = await client
      .from("messages")
      .select("*")
      .eq("chat_id", CHAT)
      .order("created_at")
    const running = messages?.filter((m) => m.kind === "running") ?? []
    expect(running).toHaveLength(1)
    expect(running[0]?.body).toBe(
      "Campaign created. I put 8 tasks on the shared list and assigned them.",
    )
    expect(messages?.filter((m) => m.sender === "you" && m.body === "Create campaign")).toHaveLength(1)

    // The real worker loop: read one message (`plan_start`), create the tasks
    // through @rr/orchestrator, start the first three, then exit.
    runOrchestratorOnce()

    const { data: tasks } = await client
      .from("tasks")
      .select("*")
      .eq("campaign_id", campaign.id)
      .order("code")
    expect(tasks).toHaveLength(8)
    expect(tasks?.map((t) => t.code)).toEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"])
    expect(tasks?.map((t) => t.agent_id)).toEqual([
      "scout",
      "ollie",
      "inky",
      "ollie",
      "bea",
      "inky",
      "zip",
      "coco",
    ])
    expect(tasks?.find((t) => t.code === "T3")?.depends_on).toEqual(["T1", "T2"])
    expect(["T1", "T2", "T8"].map((code) => tasks?.find((t) => t.code === code)?.state)).toEqual([
      "working",
      "working",
      "working",
    ])
    expect(["T3", "T4", "T5", "T6", "T7"].map((code) => tasks?.find((t) => t.code === code)?.state)).toEqual([
      "submitted",
      "submitted",
      "submitted",
      "submitted",
      "submitted",
    ])
    console.log(`orchestrator tasks: ${tasks?.map((t) => `${t.code}=${t.state}`).join(" ")}`)

    // Still one campaign after the worker created the task graph.
    const { data: afterWorker } = await client
      .from("campaigns")
      .select("id")
      .eq("workspace_id", WS)
    expect(afterWorker).toHaveLength(1)
  }, 180_000)

  it("rejects an incomplete plan and leaves the chat unlinked", async () => {
    const rpc = client.rpc.bind(client) as unknown as CreateCampaign
    const reply = await rpc("create_campaign_from_plan", {
      p_chat_id: EMPTY_CHAT,
      p_plan: { title: "", steps: [] },
    })
    expect(reply.error).toBeNull()
    expect(reply.data?.status).toBe("invalid_plan")

    const { data: chat } = await client
      .from("chats")
      .select("campaign_id")
      .eq("id", EMPTY_CHAT)
      .single()
    expect(chat?.campaign_id).toBeNull()

    const { data: campaigns } = await client.from("campaigns").select("id").eq("workspace_id", WS)
    expect(campaigns).toHaveLength(1) // only the one the first test created
  }, 30_000)
})
