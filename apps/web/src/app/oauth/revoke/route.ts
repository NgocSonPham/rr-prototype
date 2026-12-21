import { cors, oauthOptions, respond } from "@/lib/mcp/auth/protocol"
import { revokeToken } from "@/lib/mcp/auth/tokens"

export const runtime = "nodejs"
export const OPTIONS = oauthOptions

export async function POST(request: Request): Promise<Response> {
  return cors(await respond(() => revokeToken(request)))
}
