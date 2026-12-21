import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Check your email")

export default function CheckEmailLayout({ children }: { children: React.ReactNode }) {
  return children
}
