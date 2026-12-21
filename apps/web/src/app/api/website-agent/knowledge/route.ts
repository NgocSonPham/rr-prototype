// Signed-in draft CRUD for the Knowledge tab: list, get, create, update,
// delete and restore knowledge items on the agent's draft version.
import { handleKnowledge } from "@/lib/website-agent/knowledge/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleKnowledge(request)
}
