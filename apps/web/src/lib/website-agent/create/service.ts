// Server side of Create: validate the signed-in input, resolve the template on
// the server (so the browser cannot send its own persona) and run the
// retry-safe create transaction. Called by the signed-in route with the
// service-role client; the RPC itself checks the workspace role.

import type { Db } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { templateById, templateSnapshot, isReplyLanguage, isSetupLocale, setupLocaleFor, type SetupLocale } from "../templates"
import type { ReplyLanguageSetting } from "../behaviour/types"
import { AGENT_NAME_MAX, agentNameError, NAME_TAKEN, normalizeAgentName } from "../agent-name"

export type CreateAgentInput = {
  requestId: string
  name: string
  template: string
  setupLocale: SetupLocale
  /** Behaviour › Reply language of the v1 draft. */
  language: ReplyLanguageSetting
}

export type CreatedAgent = { agent_id: string; version_id: string; created: boolean }

export class CreateAgentError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
  }
}

const TEMPLATE_ERROR = "Choose a template from the list."
const NAME_ERROR = `Enter a name of 1 to ${AGENT_NAME_MAX} characters.`
const LOCALE_ERROR = "Choose English or Vietnamese."

/** Turn the untrusted request body into a validated create input. */
export function parseCreateAgent(body: Record<string, unknown>): CreateAgentInput {
  if (!isUuid(body.request_id)) throw new CreateAgentError("invalid_request_id", 400)
  if (typeof body.name !== "string") throw new CreateAgentError("invalid_name", 400)
  if (agentNameError(body.name)) throw new CreateAgentError("invalid_name", 400)
  const name = normalizeAgentName(body.name)
  if (typeof body.template !== "string" || !templateById(body.template)) {
    throw new CreateAgentError("invalid_template", 400)
  }
  // `language` is the reply language (default: the visitor's). The greeting
  // language follows it unless an older caller sends setup_locale itself.
  const rawLanguage = body.language ?? "match"
  if (!isReplyLanguage(rawLanguage)) throw new CreateAgentError("invalid_language", 400)
  const language: ReplyLanguageSetting = rawLanguage
  const rawLocale = body.setup_locale ?? setupLocaleFor(language)
  if (!isSetupLocale(rawLocale)) throw new CreateAgentError("invalid_setup_locale", 400)
  const setupLocale: SetupLocale = rawLocale
  return { requestId: body.request_id, name, template: body.template, setupLocale, language }
}

export function createErrorMessage(code: string): string {
  switch (code) {
    case "invalid_template": return TEMPLATE_ERROR
    case "invalid_name": return NAME_ERROR
    case "invalid_setup_locale": return LOCALE_ERROR
    case "invalid_language": return LOCALE_ERROR
    case "name_taken": return NAME_TAKEN
    case "create_forbidden": return "Your workspace role cannot create a website agent."
    case "not_signed_in": return "Sign in again to create a website agent."
    default: return "The website agent could not be created."
  }
}

export async function createWebsiteAgent(
  admin: Db,
  callerId: string,
  workspaceId: string,
  input: CreateAgentInput,
): Promise<CreatedAgent> {
  const template = templateById(input.template)
  if (!template) throw new CreateAgentError("invalid_template", 400)

  const { data, error } = await admin.rpc("create_website_agent", {
    p_workspace_id: workspaceId,
    p_actor_id: callerId,
    p_request_id: input.requestId,
    p_name: input.name,
    p_template: template.id,
    p_setup_locale: input.setupLocale,
    p_persona: template.persona,
    p_snapshot: templateSnapshot(template, input.language),
  }).single()

  if (error?.code === "23505") throw new CreateAgentError("name_taken", 409)
  if (error?.code === "42501") throw new CreateAgentError("create_forbidden", 403)
  if (error?.code === "22023") throw new CreateAgentError("invalid_create", 400)
  if (error?.code === "P0002") throw new CreateAgentError("not_found", 404)
  if (error || !data) throw new CreateAgentError("create_failed", 500)

  return { agent_id: data.agent_id, version_id: data.version_id, created: data.created }
}