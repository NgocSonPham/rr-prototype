import type { Metadata } from "next"
import { privatePageMetadata } from "../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata(
  "Workspace",
  "Private company and project workspace on RevenuesRocket.ai.",
)

export default function AppWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return children
}
