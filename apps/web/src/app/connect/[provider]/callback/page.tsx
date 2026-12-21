// The redirect URI every provider sends the user back to:
// <APP_URL>/connect/<provider>/callback. A static page (it also works in the
// static export); the client part posts code + state to the server route,
// which does the exchange. The code is useless without our client secret.
import type { Metadata } from "next"
import { CONNECT_PROVIDERS } from "@/lib/connect/catalog"
import { privatePageMetadata } from "@/lib/product-seo"
import { CallbackClient } from "./callback-client"

export const metadata: Metadata = privatePageMetadata("Connect channel")
export const dynamicParams = false

export function generateStaticParams() {
  return CONNECT_PROVIDERS.map((provider) => ({ provider }))
}

export default async function ConnectCallbackPage({ params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params
  return <CallbackClient provider={provider} />
}
