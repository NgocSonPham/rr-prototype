// Signed-in draft API for the Behaviour tab: tone, reply language, handoff
// settings and rules (the version's skills).
import { handleBehaviour } from "@/lib/website-agent/behaviour/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleBehaviour(request)
}
