import { registerClient } from "@/lib/mcp/auth/client"
import { cors, oauthOptions, respond } from "@/lib/mcp/auth/protocol"

export const runtime = "nodejs"
export const OPTIONS = oauthOptions

export async function POST(request: Request): Promise<Response> {
  return cors(await respond(() => registerClient(request)))
}
