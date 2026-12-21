"use client"

import { useState, type ReactNode } from "react"
import {
  BotIcon,
  BrainIcon,
  Building2Icon,
  CalendarDays,
  CheckIcon,
  CreditCardIcon,
  FolderKanbanIcon,
  ImagesIcon,
  ListChecks,
  PaletteIcon,
  PlusIcon,
  RocketIcon,
  UsersIcon,
  WorkflowIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { navigateWorkspaceClient } from "../loading-overlay"
import { findProject } from "./dashboard-nav"

export type DashboardCommandMenuProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: Company
  orgs: Company[]
  projectId?: string
  hasAssets?: boolean
  inProject?: boolean
  children?: ReactNode
}

/** Shared command dialog: company switches, home, assets and projects in both scopes. */
export function DashboardCommandMenu(props: DashboardCommandMenuProps) {
  if (!props.open) return null
  return <DashboardCommandMenuContent {...props} />
}

function DashboardCommandMenuContent({
  open,
  onOpenChange,
  org,
  orgs,
  projectId,
  hasAssets,
  inProject,
  children,
}: DashboardCommandMenuProps) {
  const companies = orgs.some((company) => company.id === org.id) ? orgs : [org, ...orgs]
  const current = findProject(org, projectId)
  const showAssets = !!inProject || !!hasAssets
  const [query, setQuery] = useState("")
  const projectQuery = query.trim()

  const go = (href: string) => {
    onOpenChange(false)
    if (href.startsWith("#")) window.location.hash = href
    else navigateWorkspaceClient(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Jump to a page, company or project">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder={children ? "Search pages, agents, actions…" : "Search companies, projects and actions…"}
      />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Company">
          <CommandItem
            keywords={["approvals", "my tasks", "tasks", "inbox"]}
            onSelect={() => go("/" + org.slug + "?tasks=mine")}
          >
            <ListChecks /> Approvals &amp; Tasks
          </CommandItem>
          <CommandItem keywords={["calendar", "schedule"]} onSelect={() => go("/" + org.slug + "?section=schedule")}>
            <CalendarDays /> Schedule
          </CommandItem>
          <CommandItem keywords={["agents", "team", "crew"]} onSelect={() => go("/" + org.slug + "?section=agents")}>
            <BotIcon /> Agent Team
          </CommandItem>
          <CommandItem keywords={["workflows", "automation"]} onSelect={() => go("/" + org.slug + "?section=workflows")}>
            <WorkflowIcon /> Workflows
          </CommandItem>
          <CommandItem keywords={["brand", "kit", "voice"]} onSelect={() => go("/" + org.slug + "?section=brand")}>
            <PaletteIcon /> Brand Kit
          </CommandItem>
          <CommandItem keywords={["brain", "knowledge"]} onSelect={() => go("/" + org.slug + "?section=brain")}>
            <BrainIcon /> Brain
          </CommandItem>
          {showAssets && (
            <CommandItem
              keywords={["library", "media", "files", "logos", "images", "assets"]}
              onSelect={() => go(inProject ? "#company-assets" : "/" + org.slug + "?library=assets")}
            >
              <ImagesIcon /> Assets
            </CommandItem>
          )}
          {org.canCreate && (
            <>
              <CommandItem keywords={["people", "members", "team"]} onSelect={() => go("/" + org.slug + "?section=people")}>
                <UsersIcon /> People
              </CommandItem>
              <CommandItem keywords={["projects", "admin"]} onSelect={() => go("/" + org.slug + "?section=projects")}>
                <FolderKanbanIcon /> Projects
              </CommandItem>
              <CommandItem keywords={["billing", "usage", "credits"]} onSelect={() => go("/" + org.slug + "?section=billing")}>
                <CreditCardIcon /> Usage &amp; Billing
              </CommandItem>
            </>
          )}
          {projectQuery !== "" &&
            org.projects.map((project) => (
              <CommandItem
                key={project.id}
                value={`${project.name} ${project.id}`}
                keywords={["project", project.slug]}
                onSelect={() => go("/" + org.slug + "/" + project.slug)}
              >
                <RocketIcon /> {project.name}
                {current?.id === project.id && <CheckIcon className="ml-auto size-4 text-primary" />}
              </CommandItem>
            ))}
          {org.canCreate && (
            <CommandItem keywords={["create", "new"]} onSelect={() => go("/" + org.slug + "?new=1")}>
              <PlusIcon /> New project
            </CommandItem>
          )}
          {companies
            .filter((company) => company.id !== org.id)
            .map((company) => (
              <CommandItem
                key={company.id}
                keywords={["company", "switch", company.slug]}
                onSelect={() => go("/" + company.slug)}
              >
                <Building2Icon /> Switch to {company.name}
              </CommandItem>
            ))}
          <CommandItem keywords={["companies", "switch"]} onSelect={() => go("/app?companies=1")}>
            <Building2Icon /> All companies
          </CommandItem>
        </CommandGroup>
        {children}
      </CommandList>
    </CommandDialog>
  )
}
