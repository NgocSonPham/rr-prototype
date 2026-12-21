// Local Supabase system test for the demo sign-in (#56). Skipped by default
// (and in CI): run it against a running local Supabase reset with the demo data
// (scripts/demo/reset.sh local --demo), then:
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… \
//   NEXT_PUBLIC_DEMO_EMAIL=demo@workoptional.ai DEMO_PASSWORD=demo-password \
//     pnpm --filter @rr/web test
//
// It proves the acceptance line end to end: with only the anon key, a signed-in
// demo user reads the seeded rows through RLS, while a signed-out anon client
// reads nothing.

import { describe, expect, it } from "vitest"
import { createClient } from "@supabase/supabase-js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const email = process.env.NEXT_PUBLIC_DEMO_EMAIL ?? ""
const password = process.env.DEMO_PASSWORD ?? ""

describe.skipIf(!RUN || !url || !anon || !email || !password)(
  "demo sign-in (local Supabase system test)",
  () => {
    let client!: SupabaseClient<Database>

    it("signs in as the demo user and reads the seeded rows through RLS", async () => {
      // Same anon client the app uses: no session, no service-role key.
      client = createClient<Database>(url, anon, { auth: { persistSession: false } })

      // Signed out, the anon key reads nothing (RLS returns no rows).
      const anonRead = await client.from("inbox_items").select("id")
      expect(anonRead.error).toBeNull()
      expect(anonRead.data).toEqual([])

      // Sign in as the seeded demo user.
      const { data, error } = await client.auth.signInWithPassword({ email, password })
      expect(error).toBeNull()
      expect(data.session).toBeTruthy()
      expect(data.user?.email).toBe(email)

      // Now the session reads the seeded campaign and inbox.
      const campaigns = await client.from("campaigns").select("id")
      expect(campaigns.error).toBeNull()
      expect(campaigns.data).toHaveLength(1)

      const inbox = await client.from("inbox_items").select("id")
      expect(inbox.error).toBeNull()
      expect(inbox.data).toHaveLength(3)

      // And signing out hides the rows again.
      const { error: signOutError } = await client.auth.signOut()
      expect(signOutError).toBeNull()
      const after = await client.from("inbox_items").select("id")
      expect(after.error).toBeNull()
      expect(after.data).toEqual([])
    }, 30000)
  },
)
