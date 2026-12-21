import { loadConfig } from "@rr/llm"
import { agentModel } from "@/lib/website-agent/model"
import { widgetPreviewHandler } from "./handler"

export const runtime = "nodejs"
export const maxDuration = 300

// No OPTIONS handler and no CORS headers: only the portal's own pages can call it.
export function POST(request: Request): Promise<Response> {
  return widgetPreviewHandler({ model: loadConfig().apiKey ? agentModel : null })(request)
}
