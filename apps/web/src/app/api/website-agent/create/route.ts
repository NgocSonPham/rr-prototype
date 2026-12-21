// Signed-in create of a website agent and its unpublished v1 draft.
import { handleCreateWebsiteAgent } from "@/lib/website-agent/create/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleCreateWebsiteAgent(request)
}