// Supabase browser client for the web app, plus the MOCK switch.
//
// NEXT_PUBLIC_MOCK=1 (the default in .env.example) keeps the app on the in-memory
// mock data. Set NEXT_PUBLIC_MOCK=0 (or unset it) with real Supabase keys to read
// and subscribe to the database instead. If the keys are missing the client is
// null and every hook falls back to mock data, so the app never breaks.

import { shareReads } from "./share-reads"
import { createBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

/** True when the app should render mock data rather than talk to Supabase. */
export const IS_MOCK = process.env.NEXT_PUBLIC_MOCK === "1" || !url || !anon

let client: SupabaseClient<Database> | null = null

/** The shared browser client, or null when there is nothing to connect to. */
export function getClient(): SupabaseClient<Database> | null {
  if (IS_MOCK || !url || !anon) return null
  if (!client) client = createBrowserClient<Database>(url, anon, {
    global: { fetch: shareReads(url, (input, init) => fetch(input, init)) },
  })
  return client
}

/** The workspace the demo lives in (slug from supabase/seeds/demo.sql). */
export const DEMO_WORKSPACE_SLUG = "workoptional"

/**
 * Demo sign-in email, prefilled on the sign-in page. Read from env
 * (apps/web/.env.local) so it is never hard-coded in the app; .env.example
 * holds a placeholder. It matches the demo user created in supabase/seed.sql.
 * The password is deliberately not bundled: every NEXT_PUBLIC_* value ships in
 * the browser bundle, so the user types the password instead.
 */
export const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL ?? ""
