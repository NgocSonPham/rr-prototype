import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { IS_RELEASE } from "@/lib/release";
import { complete, loadConfig } from "@rr/llm";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 24_000;
const RATE_LIMIT = 8;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_KEYS = 5_000;

const SYSTEM_PROMPT = [
  "You are a company planning assistant.",
  "Help the user plan and think through company-level topics using only this conversation.",
  "You have no tools and cannot take actions.",
  "Be concise and practical. If information is missing, say so and ask a brief clarifying question.",
].join(" ");

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  id: uuidSchema,
  prompt: z.string().trim().min(1).max(4000),
});

const rate = new Map<string, number[]>();

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (rate.get(userId) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    rate.set(userId, recent);
    return true;
  }
  recent.push(now);
  rate.delete(userId);
  rate.set(userId, recent);
  while (rate.size > RATE_MAX_KEYS) {
    const oldest = rate.keys().next().value;
    if (oldest === undefined || oldest === userId) break;
    rate.delete(oldest);
  }
  return false;
}

function userClient(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

type Context =
  | { error: string; status: number }
  | {
      org: string;
      userId: string;
      supabase: NonNullable<ReturnType<typeof userClient>>;
    };

async function context(request: Request): Promise<Context> {
  if (IS_RELEASE) return { error: "Unavailable.", status: 404 };
  const org = uuidSchema.safeParse(request.headers.get("x-company"));
  if (!org.success) return { error: "Invalid request.", status: 400 };

  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim();
  if (!token) return { error: "Unauthorized.", status: 401 };

  const supabase = userClient(token);
  if (!supabase) return { error: "Server unavailable.", status: 500 };

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return { error: "Unauthorized.", status: 401 };

  const membership = await supabase.rpc("company_chat_member", { company: org.data });
  if (membership.error || membership.data !== true) {
    return { error: "Forbidden.", status: 403 };
  }

  return { org: org.data, userId: authData.user.id, supabase };
}

export async function GET(request: Request) {
  const ctx = await context(request);
  if ("error" in ctx) return fail(ctx.status, ctx.error);

  const { data, error } = await ctx.supabase
    .from("company_chat_turns")
    .select("id,prompt,answer")
    .eq("org_id", ctx.org)
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return fail(500, "Unable to load chat.");

  return NextResponse.json({ turns: (data ?? []).reverse() }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? "Infinity");
  if (!Number.isFinite(declaredLength) || declaredLength > MAX_BODY_BYTES) {
    return fail(413, "Request too large.");
  }

  const ctx = await context(request);
  if ("error" in ctx) return fail(ctx.status, ctx.error);
  const { org, userId, supabase } = ctx;

  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return fail(413, "Request too large.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return fail(400, "Invalid request.");
  }
  const input = bodySchema.safeParse(payload);
  if (!input.success) return fail(400, "Invalid request.");
  const { id, prompt } = input.data;

  const existing = await supabase
    .from("company_chat_turns")
    .select("id,prompt,answer")
    .eq("id", id)
    .eq("org_id", org)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.error) return fail(500, "Unable to load chat.");
  if (existing.data) return NextResponse.json({ turn: existing.data });

  if (rateLimited(userId)) return fail(429, "Too many requests.");

  const priorResult = await supabase
    .from("company_chat_turns")
    .select("prompt,answer")
    .eq("org_id", org)
    .eq("user_id", userId)
    .neq("id", id)
    .order("created_at", { ascending: false })
    .limit(4);
  if (priorResult.error) return fail(500, "Unable to load chat.");

  const history = (priorResult.data ?? [])
    .slice()
    .reverse()
    .flatMap((turn) => [
      { role: "user" as const, content: turn.prompt },
      { role: "assistant" as const, content: turn.answer },
    ]);

  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    ...history,
    { role: "user" as const, content: prompt },
  ];

  const config = loadConfig();
  if (!config.apiKey) return fail(503, "Assistant unavailable.");
  let answer: string;
  try {
    const result = await complete(
      { messages },
      {
        ...config,
        retries: 0,
        fallbackModel: config.model,
        timeoutMs: 45_000,
        maxTokens: 1_600,
      },
    );
    if (!result || typeof result.text !== "string") {
      return fail(502, "Assistant unavailable.");
    }
    answer = result.text.trim();
  } catch {
    return fail(502, "Assistant unavailable.");
  }
  if (!answer || answer.length > 12_000) {
    return fail(502, "Assistant unavailable.");
  }

  const recheck = await supabase.rpc("company_chat_member", { company: org });
  if (recheck.error || recheck.data !== true) {
    return fail(403, "Forbidden.");
  }

  const admin = adminClient();
  if (!admin) return fail(500, "Unable to save chat.");

  const { error: saveError } = await admin.from("company_chat_turns").insert({
    org_id: org,
    user_id: userId,
    id,
    prompt,
    answer,
  });
  if (saveError) {
    const raced = await supabase
      .from("company_chat_turns")
      .select("id,prompt,answer")
      .eq("id", id)
      .eq("org_id", org)
      .eq("user_id", userId)
      .maybeSingle();
    if (raced.data) return NextResponse.json({ turn: raced.data });
    return fail(500, "Unable to save chat.");
  }

  return NextResponse.json({ turn: { id, prompt, answer } });
}
