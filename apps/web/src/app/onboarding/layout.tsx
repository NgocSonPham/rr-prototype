import type { Metadata } from "next"
import { privatePageMetadata } from "../../lib/product-seo"

export const metadata: Metadata = privatePageMetadata("Onboarding")

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return children
}
