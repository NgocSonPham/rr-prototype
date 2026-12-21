import { z } from "zod"
import { bearerToken, hashToken } from "../auth"
import { findClient, oauthDatabase, type OAuthDatabaseClient } from "./database"
import {
  OAuthProblem, PKCE_CHALLENGE, callbackUrl, checkScope, issuer, json, matchesRedirect,
  parameter, randomCredential, readJson, requestResource, required,
} from "./protocol"

const consentInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("inspect"), query: z.string().min(1).max(8192) }),
  z.object({
    action: z.literal("allow"),
    query: z.string().min(1).max(8192),
    userId: z.uuid(),
    projectId: z.uuid(),
    agentId: z.uuid().nullable(),
  }),
  z.object({ action: z.literal("deny"), query: z.string().min(1).max(8192), userId: z.uuid() }),
])

export async function consent(request: Request): Promise<Response> {
  const input = consentInput.safeParse(await readJson(request))
  if (!input.success) throw new OAuthProblem("invalid_request", "Invalid consent request.")
  const decision = input.data
  const params = new URLSearchParams(decision.query)
  const db = oauthDatabase()
  const issuerUrl = issuer()
  const client = await findClient(db, parameter(params, "client_id", 120), issuerUrl)
  const redirectUri = required(params, "redirect_uri")
  if (!client || !matchesRedirect(redirectUri, client.redirect_uris)) {
    throw new OAuthProblem("invalid_request", "This client or redirect URI is not registered.")
  }

  const state = parameter(params, "state")
  function redirect(result: { code: string } | { error: string; error_description: string }) {
    return json({ redirect: callbackUrl(redirectUri, issuerUrl, state, result) })
  }

  let audience: string
  let challenge: string
  try {
    if (parameter(params, "response_type", 40) !== "code") {
      throw new OAuthProblem("unsupported_response_type", "Use the authorization code flow.")
    }
    checkScope(parameter(params, "scope", 100))
    audience = requestResource(params, issuerUrl)
    const supplied = parameter(params, "code_challenge", 128)
    if (parameter(params, "code_challenge_method", 10) !== "S256" ||
        !supplied || !PKCE_CHALLENGE.test(supplied)) {
      throw new OAuthProblem("invalid_request", "An S256 PKCE challenge is required.")
    }
    challenge = supplied
  } catch (error) {
    if (error instanceof OAuthProblem) return redirect({ error: error.code, error_description: error.message })
    throw error
  }

  const session = bearerToken(request.headers.get("authorization"))
  if (!session) throw new OAuthProblem("login_required", "Sign in to WorkOptional.", 401)
  const { data: { user }, error: authError } = await db.auth.getUser(session)
  if (authError || !user || user.is_anonymous) {
    throw new OAuthProblem("login_required", "Sign in to WorkOptional.", 401)
  }
  if (decision.action !== "inspect" && decision.userId !== user.id) {
    throw new OAuthProblem("access_denied", "Your account changed. Open the connection again.", 403)
  }

  if (decision.action === "deny") {
    return redirect({ error: "access_denied", error_description: "The user cancelled authorization." })
  }

  if (decision.action === "inspect") {
    const projects = await connectableProjects(db, user.id)
    if (!projects.length) {
      throw new OAuthProblem("access_denied", "Your account has no project to connect yet. Create one in WorkOptional first.", 403)
    }
    const fullName: unknown = user.user_metadata.full_name
    return json({
      clientName: client.name,
      issuerHost: new URL(issuerUrl).host,
      callbackHost: new URL(redirectUri).host,
      signedInAs: typeof fullName === "string" && fullName.trim() ? fullName : user.email ?? "",
      userId: user.id,
      projects,
    })
  }

  // The project is the user's choice; the membership row decides whether they
  // may grant it. A project they do not belong to is refused like a viewer's.
  const workspaceId = decision.projectId
  const { data: canAuthorize, error: membershipError } = await db.rpc("mcp_oauth_can_authorize", {
    p_workspace_id: workspaceId,
    p_user_id: user.id,
  })
  if (membershipError) throw membershipError
  if (!canAuthorize) {
    throw new OAuthProblem("access_denied", "This account cannot grant access to that project.", 403)
  }

  if (decision.agentId) {
    const { data: agent, error } = await db.from("website_agents").select("id")
      .eq("workspace_id", workspaceId).eq("id", decision.agentId).maybeSingle()
    if (error) throw error
    if (!agent) throw new OAuthProblem("access_denied", "Choose an assistant of this project.", 403)
  }

  const code = randomCredential()
  const { error } = await db.from("mcp_oauth_codes").insert({
    code_hash: hashToken(code),
    client_id: client.id,
    user_id: user.id,
    workspace_id: workspaceId,
    agent_id: decision.agentId,
    redirect_uri: redirectUri,
    resource: audience,
    code_challenge: challenge,
  })
  if (error) throw error
  return redirect({ code })
}

export type ConnectableProject = {
  id: string
  name: string
  active: boolean
  agents: { id: string; name: string }[]
}

/**
 * The projects this user may connect: those where they are an owner, admin or
 * member (the same rule as mcp_oauth_can_authorize), their active one first.
 */
async function connectableProjects(db: OAuthDatabaseClient, userId: string): Promise<ConnectableProject[]> {
  const [members, settings] = await Promise.all([
    db.from("members").select("workspace_id, workspaces(name)").eq("user_id", userId)
      .in("role", ["owner", "admin", "member"]).order("created_at"),
    db.from("member_settings").select("active_workspace_id").eq("user_id", userId).maybeSingle(),
  ])
  if (members.error) throw members.error
  if (settings.error) throw settings.error
  const ids = members.data.map(row => row.workspace_id)
  if (!ids.length) return []
  const { data: agents, error } = await db.from("website_agents").select("id, name, workspace_id")
    .in("workspace_id", ids).order("name")
  if (error) throw error
  const active = settings.data?.active_workspace_id
  return members.data
    .map(row => ({
      id: row.workspace_id,
      name: row.workspaces?.name ?? "Project",
      active: row.workspace_id === active,
      agents: agents.filter(agent => agent.workspace_id === row.workspace_id).map(({ id, name }) => ({ id, name })),
    }))
    .sort((a, b) => Number(b.active) - Number(a.active))
}
