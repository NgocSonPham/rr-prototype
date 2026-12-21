// The signed-in person's role in a project, for deciding what a screen offers.
// The database enforces the same rules (supabase/migrations/*_role_permissions.sql);
// the rules themselves are in ../project-settings (canEditContent, canEditGeneral…).

import { isMemberRole, type MemberRole } from "../project-settings"
import type { getClient } from "./client"

type Client = NonNullable<ReturnType<typeof getClient>>

/** The caller's role in `workspaceId`, or null when they are not a member (or not signed in). */
export async function readMyRole(client: Client, workspaceId: string): Promise<MemberRole | null> {
  const { data: session } = await client.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) return null
  const { data, error } = await client.from("members").select("role")
    .eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle()
  if (error) throw new Error("Your role in this project could not be loaded.")
  return isMemberRole(data?.role) ? data.role : null
}
