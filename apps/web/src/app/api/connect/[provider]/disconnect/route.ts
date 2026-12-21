// POST /api/connect/<provider>/disconnect: revokes at the provider where possible, marks the connection revoked and deletes its secret.
// Logic: src/lib/connect/handlers.ts. Server only; never returns a token or secret.
import { disconnect, providerParams, type ProviderParams } from "@/lib/connect/handlers"

export const runtime = "nodejs"
export const dynamicParams = false
export function generateStaticParams() {
  return providerParams()
}

export function POST(request: Request, ctx: ProviderParams): Promise<Response> {
  return disconnect(request, ctx)
}
