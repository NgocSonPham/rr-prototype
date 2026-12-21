"use client"

import { LoadingState } from "../ui/loading-state"
import AssetLibrary from "./asset-library"
import { useContext, useState } from "react"
import { HardDrive } from "lucide-react"
import { useSession } from "@/lib/auth"
import { useStore } from "@/lib/store"
import { matchPath, type Company } from "@/lib/entry-path"
import { useLiveRows } from "@/lib/data/realtime"
import { CompanyContext } from "../shell/project-switcher"
import { DrivePicker } from "./drive-picker"

export function CompanyLibrary({ org }: { org: Company }) {
  const { user, loading } = useSession()
  const [selection, setSelection] = useState({ id: "", attached: false })
  // The directory only contains this user's memberships. Never trust an old selection.
  const project = org.projects.find(item => item.id === selection.id)
  if (loading) return <LoadingState label="Loading assets" size="page" />
  return user ? (
    <AssetLibrary
      key={[user.id, org.id, project?.id, selection.attached].join(":")}
      scope={{ user: user.id, company: org.id, project: project?.id ?? null, library: project ? "project" : "company" }}
      companyName={org.name}
      projectName={project?.name}
      attached={!!project && selection.attached}
      directory={org.projects}
      onSelectProject={id => setSelection({ id, attached: false })}
      onLibrary={next => setSelection({ id: next === "company" ? "" : project?.id ?? "", attached: next === "attached" })}
    />
  ) : (
    <p role="alert" className="p-8">
      Sign in to open Company Assets.
    </p>
  )
}

function DriveStatus({ project }: { project: string }) {
  const { rows } = useLiveRows("connections")
  const drive = rows.find(
    (c) => c.workspace_id === project && c.provider === "google" && c.capabilities.includes("drive_read"),
  )
  if (!drive || !["connected", "limited"].includes(drive.status)) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-card px-5 py-2 text-xs text-muted-foreground">
      <HardDrive size={15} />
      <a className="underline" href="#connections">
        Google Drive
      </a>
      <span>External files stay in Drive.</span>
      <DrivePicker workspaceId={project} compact />
    </div>
  )
}

export function ProjectLibrary() {
  const org = useContext(CompanyContext)
  const { user } = useSession()
  const { view, setView } = useStore()
  const project = org && matchPath([org], window.location.pathname)?.project
  if (!org || !project || !user)
    return (
      <p className="p-8" role="alert">
        Open a signed-in project to use Assets.
      </p>
    )
  const library = view === "company-assets" ? "company" : "project"
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        <AssetLibrary
          key={user.id + org.id + project.id + view}
          attached={view === "attached-assets"}
          scope={{ company: org.id, project: project.id, user: user.id, library }}
          companyName={org.name}
          projectName={project.name}
          onLibrary={(next) =>
            setView(
              next === "project" ? "assets" : next === "attached" ? "attached-assets" : "company-assets",
            )
          }
        />
      </div>
      {library === "project" && <DriveStatus project={project.id} />}
    </div>
  )
}
