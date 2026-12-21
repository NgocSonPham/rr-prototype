// POST /api/connect/<provider>/start: form post from the connect modal; redirects (303) to the provider's sign-in with state (+PKCE) and only the scopes for the picked capabilities.
// Logic: src/lib/connect/handlers.ts. Server only; never returns a token or secret.
import { startConnect, providerParams, type ProviderParams } from "@/lib/connect/handlers"

export const runtime = "nodejs"
export const dynamicParams = false
export function generateStaticParams() {
  return providerParams()
}

export function POST(request: Request, ctx: ProviderParams): Promise<Response> {
  return startConnect(request, ctx)
}
