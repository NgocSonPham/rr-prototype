import type { Metadata } from "next"
import { privatePageMetadata } from "../../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Forgot password")

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children
}
