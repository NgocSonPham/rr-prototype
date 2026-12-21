"use client"

import { createContext, useContext } from "react"
import type { Company } from "@/lib/entry-path"
import { IS_RELEASE } from "@/lib/release"
import { navigateWorkspaceClient } from "../loading-overlay"
import { useRouter } from "next/navigation"
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu"
import { switchProject, useProjects } from "../../lib/data/projects"
import { useBrandKit, useLogoUrls } from "../../lib/data/brand-kit"
import { ProjectLogo } from "./project-logo"

export const CompanyContext = createContext<Company | null>(null)

/**
 * Existing companies start projects in project intake. Release mode uses
 * the shorter onboarding flow.
 */
export function ProjectSwitcher({ fallbackName }: { fallbackName: string }) {
  const router = useRouter()
  const org = useContext(CompanyContext)
  const { projects } = useProjects()
  const active = projects.find((p) => p.active)
  const name = active?.name ?? fallbackName
  // The project's mark: the logo from Project settings, else (active project) its brand kit icon or main logo
  // (owner 10 Dec: "dùng làm logo luôn"); initials on the project's color when it has none. Same mark in the list.
  const { saved } = useBrandKit()
  const logos = saved?.identity.logos ?? []
  const mark = logos.find((l) => l.variant === "icon") ?? logos.find((l) => l.isPrimary)
  const urls = useLogoUrls(mark ? [mark] : [])
  const markUrl = mark ? urls[mark.path] : undefined
  const logoOf = (p?: { logoUrl?: string; active: boolean }) =>
    p?.logoUrl ?? (!p || p.active ? markUrl : undefined)

  const items = org ? projects.filter((p) => org.projects.some((i) => i.id === p.id)) : projects
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            data-testid="project-switcher"
            className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 hover:bg-accent"
          >
            <ProjectLogo name={name} src={logoOf(active)} />
            <span className="max-w-[140px] truncate font-semibold sm:max-w-[180px]">{name}</span>
            <ChevronsUpDownIcon className="size-3.5 shrink-0 text-faint" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {org && (
            <>
              <DropdownMenuItem onSelect={() => navigateWorkspaceClient("/" + org.slug)}>
                &larr; {org.name}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigateWorkspaceClient("/app?companies=1")}>
                All companies
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuLabel className="text-[11.5px] font-medium text-faint">Projects</DropdownMenuLabel>
          {items.map((p) => (
            <DropdownMenuItem
              key={p.id}
              onSelect={() =>
                !p.active && (org ? navigateWorkspaceClient("/" + org.slug + "/" + p.slug) : void switchProject(p.id))
              }
              className="gap-2"
            >
              <ProjectLogo name={p.name} src={logoOf(p)} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.onboarding && !p.onboarding.completed && (
                <span className="flex items-center gap-1 text-[11px] text-warning" data-testid="project-setup">
                  <span className="size-1.5 rounded-full bg-warning" /> Setup
                </span>
              )}
              {p.active && <CheckIcon className="size-4 text-primary" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {(!org || org.canCreate) && (
            <DropdownMenuItem
              onSelect={() =>
                org && !IS_RELEASE
                  ? navigateWorkspaceClient("/" + org.slug + "?new=1")
                  : router.push("/onboarding?new=1")
              }
              className="gap-2"
              data-testid="new-project"
            >
              <PlusIcon className="size-4" /> New project
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
