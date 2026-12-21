import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Signing in")

export default function AuthCallbackLayout({ children }: { children: React.ReactNode }) {
  return children
}
