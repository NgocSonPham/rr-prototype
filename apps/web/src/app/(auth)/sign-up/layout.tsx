import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata(
  "Create account",
  "Create your RevenuesRocket.ai account.",
)

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children
}
