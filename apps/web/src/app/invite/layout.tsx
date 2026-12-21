import type { Metadata } from "next"
import { privatePageMetadata } from "../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Accept invitation")

export default function InviteLayout({ children }: { children: React.ReactNode }) {
  return children
}
