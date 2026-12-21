import type { Metadata } from "next"
import ConsentPage from "./consent-page"

export const metadata: Metadata = {
  title: "Connect to WorkOptional",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default function Page() {
  return <ConsentPage />
}
