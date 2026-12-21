"use client"

import * as React from "react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { ApprovalsHub } from "./approvals-hub"
import type { ApprovalsTab } from "./approvals-types"

export function ProjectApprovalsView({
  org,
  project,
  initialTab = "all",
  initialSelectedTicketId,
  onNavigateCompany,
}: {
  org: Company
  project: EntryProject
  initialTab?: ApprovalsTab
  initialSelectedTicketId?: string
  onNavigateCompany?: (href: string) => void
}) {
  return (
    <ApprovalsHub
      org={org}
      projectFilter={project.id}
      projectName={project.name}
      rootTestId="project-approvals"
      initialTab={initialTab}
      initialSelectedTicketId={initialSelectedTicketId}
      onNavigateCompany={onNavigateCompany}
    />
  )
}
