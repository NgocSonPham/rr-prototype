"use client"

import type { Company } from "../../lib/entry-path"
import { ApprovalsHub } from "../approvals/approvals-hub"

export function CompanyTasks({
  org,
  onNavigateCompany,
  projects,
  initialProjectId,
}: {
  org: Company
  onNavigateCompany?: (href: string) => void
  projects?: Company["projects"]
  initialProjectId?: string | null
}) {
  return (
    <ApprovalsHub
      org={org}
      onNavigateCompany={onNavigateCompany}
      projects={projects}
      initialProjectId={initialProjectId}
    />
  )
}
