import { cors, oauthOptions, respond } from "@/lib/mcp/auth/protocol"
import { exchangeToken } from "@/lib/mcp/auth/tokens"

export const runtime = "nodejs"
export const OPTIONS = oauthOptions

export async function POST(request: Request): Promise<Response> {
  return cors(await respond(() => exchangeToken(request)))
}
