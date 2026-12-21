// Signed-in duplicate of an explicitly selected agent revision.
import { handleDuplicateWebsiteAgent } from "@/lib/website-agent/import/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleDuplicateWebsiteAgent(request)
}