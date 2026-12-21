// POST /api/connect/<provider>/callback: the static callback page posts code + state; verifies state, exchanges the code server side and stores the tokens encrypted.
// Logic: src/lib/connect/handlers.ts. Server only; never returns a token or secret.
import { finishConnect, providerParams, type ProviderParams } from "@/lib/connect/handlers"

export const runtime = "nodejs"
export const dynamicParams = false
export function generateStaticParams() {
  return providerParams()
}

export function POST(request: Request, ctx: ProviderParams): Promise<Response> {
  return finishConnect(request, ctx)
}
