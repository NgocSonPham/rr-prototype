import { loadConfig } from "@rr/llm"
import { agentModel } from "@/lib/website-agent/model"
import { handleQa } from "@/lib/website-agent/qa/http"

export const runtime = "nodejs"
export const maxDuration = 300

export function POST(request: Request): Promise<Response> {
  return handleQa(request, loadConfig().apiKey ? agentModel : null)
}
