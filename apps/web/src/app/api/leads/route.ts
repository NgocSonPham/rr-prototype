// POST /api/leads — capture one sign-up from the WorkOptional sandbox page (or
// the /book fallback form) into `public.leads`.
//
// The sandbox site calls this cross-origin, so the route answers CORS for
// sandbox.digiex.ai, the WorkOptional sites, this app's own origin and
// localhost. Allowed extras can be added with LEADS_ALLOWED_ORIGINS (comma list).
//
// Inserting needs to read campaigns/channels and bypass RLS, so it uses the
// service role key from the server environment only. Nothing here is exposed to
// the browser bundle.

import { createClient } from "@supabase/supabase-js"
import type { Database, Json } from "@rr/db"
import {
  cleanUtm,
  leadSource,
  normalizeEmail,
  pickChannel,
  pickContentItem,
} from "@/lib/data/leads-core"
import type { ChannelRef, ContentRef, Utm } from "@/lib/data/leads-core"

export const runtime = "nodejs"

/** The demo workspace from supabase/seeds/demo.sql (reset.sh local --demo). */
const DEMO_WORKSPACE_SLUG = "workoptional"

/** Origins the sandbox page and the book site are served from. */
const DEFAULT_ORIGINS = [
  "https://sandbox.digiex.ai",
  "https://workoptional.ai",
  "https://www.workoptional.ai",
]

function allowedOrigins(): Set<string> {
  const extra = (process.env.LEADS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
  return new Set([...DEFAULT_ORIGINS, ...extra])
}

/**
 * A browser origin may call us when it is listed, when it is localhost, or
 * when it is this app's own origin. Requests without an Origin header are not
 * browsers (curl, the server itself) and are allowed.
 */
function originAllowed(origin: string | null, self: string): boolean {
  if (!origin) return true
  if (origin === self || allowedOrigins().has(origin)) return true
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {}
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  }
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin) },
  })
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined
}

function consentedToEmail(v: unknown): boolean {
  if (v === true || v === 1) return true
  if (typeof v !== "string") return false
  return ["true", "on", "yes", "1"].includes(v.trim().toLowerCase())
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export function OPTIONS(request: Request): Response {
  const origin = request.headers.get("origin")
  if (!originAllowed(origin, new URL(request.url).origin)) return new Response(null, { status: 403 })
  return new Response(null, { status: 204, headers: corsHeaders(origin) })
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin")
  if (!originAllowed(origin, new URL(request.url).origin)) {
    return json({ ok: false, error: "origin_not_allowed" }, 403, origin)
  }

  const client = serviceClient()
  if (!client) return json({ ok: false, error: "signup_not_configured" }, 503, origin)

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400, origin)
  }
  const body = isRecord(payload) ? payload : {}

  const email = normalizeEmail(body.email)
  if (!email) return json({ ok: false, error: "email_required" }, 422, origin)

  if (!consentedToEmail(body.consent)) {
    return json({ ok: false, error: "consent_required" }, 422, origin)
  }

  const name = asString(body.name)?.trim().slice(0, 120) || null
  const utm: Utm = cleanUtm(body)
  const campaignRef = asString(body.campaign) ?? asString(body.campaign_id)

  // The demo has one workspace and one campaign; a campaign id or name lets the
  // embed script point at a specific one later.
  const { data: workspace, error: workspaceError } = await client
    .from("workspaces")
    .select("id")
    .eq("slug", DEMO_WORKSPACE_SLUG)
    .maybeSingle()
  if (workspaceError) return json({ ok: false, error: "signup_failed" }, 500, origin)
  if (!workspace) return json({ ok: false, error: "campaign_not_found" }, 404, origin)

  let campaign: { id: string; workspace_id: string } | null = null
  if (campaignRef) {
    const byId = await client
      .from("campaigns")
      .select("id, workspace_id")
      .eq("workspace_id", workspace.id)
      .eq("id", campaignRef)
      .maybeSingle()
    campaign = byId.data ?? null
    if (!campaign) {
      const byName = await client
        .from("campaigns")
        .select("id, workspace_id")
        .eq("workspace_id", workspace.id)
        .eq("name", campaignRef)
        .maybeSingle()
      campaign = byName.data ?? null
    }
  }
  if (!campaign) {
    const latest = await client
      .from("campaigns")
      .select("id, workspace_id")
      .eq("workspace_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    campaign = latest.data ?? null
  }
  if (!campaign) return json({ ok: false, error: "campaign_not_found" }, 404, origin)

  const [channelsResult, contentResult] = await Promise.all([
    client.from("campaign_channels").select("id, kind, category").eq("campaign_id", campaign.id),
    client.from("content_items").select("id, title, external_id").eq("campaign_id", campaign.id),
  ])
  const channels = (channelsResult.data ?? []) as ChannelRef[]
  const contentItems = (contentResult.data ?? []) as ContentRef[]

  const utmRecord: Record<string, string> = {}
  for (const [key, value] of Object.entries(utm)) {
    if (value) utmRecord[key] = value
  }

  const insert = {
    workspace_id: campaign.workspace_id,
    campaign_id: campaign.id,
    channel_id: pickChannel(channels, utm),
    content_item_id: pickContentItem(contentItems, utm.content),
    name,
    email,
    source: leadSource(utm),
    utm: utmRecord as Json,
    consent_at: new Date().toISOString(),
  }

  const { data: created, error } = await client
    .from("leads")
    .insert(insert)
    .select("id")
    .single()

  if (error) {
    // `unique (campaign_id, email)`: a second submit of the same address is a
    // success for the form, not an error, and creates no second lead.
    if (error.code === "23505") {
      const existing = await client
        .from("leads")
        .select("id")
        .eq("campaign_id", campaign.id)
        .eq("email", email)
        .maybeSingle()
      return json(
        {
          ok: true,
          duplicate: true,
          leadId: existing.data?.id ?? null,
          campaignId: campaign.id,
        },
        200,
        origin,
      )
    }
    console.error("POST /api/leads insert failed:", error.message)
    return json({ ok: false, error: "signup_failed" }, 500, origin)
  }

  return json(
    {
      ok: true,
      duplicate: false,
      leadId: created.id,
      campaignId: campaign.id,
      channelId: insert.channel_id,
      contentItemId: insert.content_item_id,
    },
    201,
    origin,
  )
}
