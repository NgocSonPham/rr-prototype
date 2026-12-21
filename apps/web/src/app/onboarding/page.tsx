"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { CreateCompany } from "@/components/onboarding/create-company"
import Intake from "@/components/onboarding/intake"
import type { Company } from "@/lib/entry-path"
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow"
import { ReleaseOnboarding } from "@/components/onboarding/release-onboarding"
import { isDemoOnboarded } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"

export default function OnboardingPage() {
  if (IS_RELEASE) return <ReleaseOnboarding />
  if (IS_MOCK) return <React.Suspense fallback={null}><RehearsalOnboarding /></React.Suspense>
  return <FullOnboardingEntry />
}

function RehearsalOnboarding() {
  const params = useSearchParams()
  const [companyName,remember]=React.useState<string>()
  const [org, setOrg] = React.useState<Company>()
  const allowReentry = params.get("new") === "1" || params.get("create") === "1" || params.get("legacy") === "1"

  React.useEffect(() => {
    if (!allowReentry && isDemoOnboarded()) {
      window.location.replace("/workoptional-ai")
    }
  }, [allowReentry])

  // CompanyStudio owns ?step during rehearsal. It never selects the legacy wizard.
  if (params.get("legacy") === "1") return <OnboardingFlow />
  if (!org) return <CreateCompany initialName={companyName} uid="demo" orgs={[]} onReady={(_, created) => setOrg(created)} />
  return <Intake onBack={()=>{remember(org.name);setOrg(undefined);window.history.replaceState(null,"","/onboarding")}} org={org} uid="demo" company={{ revision: 1 }} />
}

/** Live Full keeps legacy ?step URLs in the old flow; everything else belongs in /app. */
function FullOnboardingEntry() {
  const [legacy, setLegacy] = React.useState(false)

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.has("step")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only readable after mount
      setLegacy(true)
      return
    }
    location.replace(q.get("new") === "1" ? "/app?new=1" : "/app")
  }, [])

  return legacy ? <OnboardingFlow /> : null
}
