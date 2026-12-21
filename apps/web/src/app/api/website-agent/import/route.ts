// Signed-in preview/apply of a versioned UTF-8 authoring bundle against one
// destination draft revision.
import { handleWebsiteAgentImport } from "@/lib/website-agent/import/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleWebsiteAgentImport(request)
}