import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Add email")

export default function AddEmailLayout({ children }: { children: React.ReactNode }) {
  return children
}
