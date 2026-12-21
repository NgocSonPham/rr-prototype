// POST/DELETE /api/connect/<provider>/keys: save or remove a workspace's own
// app keys (or a Facebook Page token). Values are encrypted and never returned.
// Logic: src/lib/connect/handlers.ts.
import { providerParams, removeKeys, saveKeys, type ProviderParams } from "@/lib/connect/handlers"

export const runtime = "nodejs"
export const dynamicParams = false
export function generateStaticParams() {
  return providerParams()
}

export function POST(request: Request, ctx: ProviderParams): Promise<Response> {
  return saveKeys(request, ctx)
}

export function DELETE(request: Request, ctx: ProviderParams): Promise<Response> {
  return removeKeys(request, ctx)
}
