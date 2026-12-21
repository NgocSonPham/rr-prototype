import { consent } from "@/lib/mcp/auth/consent"
import { respond } from "@/lib/mcp/auth/protocol"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return respond(() => consent(request))
}
