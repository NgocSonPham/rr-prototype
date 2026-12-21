import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata(
  "Sign in",
  "Sign in to your RevenuesRocket.ai workspace.",
)

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children
}
