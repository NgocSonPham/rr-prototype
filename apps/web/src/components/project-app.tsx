"use client"

import { OpeningWorkspace, navigateWorkspaceClient } from "./loading-overlay";
import { LoadingState } from "./ui/loading-state";
import * as React from "react"
import type { Company } from "@/lib/entry-path"
import { CompanyContext } from "./shell/project-switcher"
import { useRouter } from "next/navigation"
import { useSession } from "@/lib/auth"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { entryMeta } from "@/lib/data/entry"
import { useOnboardingState } from "@/lib/data/onboarding"
import {
  AFTER_ONBOARDING_KEY,
  FINISH_LATER_KEY,
  PROMPT_KEY,
  guardTarget,
  safeAfterHash,
} from "@/lib/onboarding/state"
import { StoreProvider, useStore } from "@/lib/store"
import { AppShell } from "@/components/shell/app-shell"
import { AssistantHome } from "./assistant/home"
import { HomeView } from "@/components/views/home"
import { WorkspaceView } from "@/components/views/workspace"
import { InboxView } from "@/components/views/inbox"
import { LeadsView } from "@/components/views/leads/leads-view"
import { ConversationsView } from "@/components/views/conversations/conversations-view"
import { CampaignView } from "@/components/views/campaign"
import { CampaignsView, ChatsView } from "@/components/views/lists"
import { AgentsView } from "@/components/views/agents"
import { WorkflowsView } from "@/components/views/workflows"
import { ConnectionsView } from "@/components/views/connections"
import { ProjectOverview } from "@/components/views/project-overview"
import { CompanyStudio } from "./onboarding/brand/company-studio"
import { openBrand, type CompanyBrand } from "./onboarding/company-brand"
import { BrandKitView } from "@/components/views/brand-kit"
import { BrainView } from "@/components/views/brain"
import { ChatWidgetView } from "@/components/views/chat-widget"
import { WebsiteAgentsView } from "@/components/views/website-agents/website-agents"
import { AccountView } from "@/components/views/account/account"
import { ProjectSettingsView } from "@/components/views/project-settings"
import { IS_RELEASE } from "@/lib/release"
import { releaseGuard } from "@/lib/onboarding/release-steps"

import { ProjectLibrary } from "./views/project-library"
import { ProjectScheduleView } from "./schedule/project-schedule-view"
import { ProjectConnectorsView } from "./connectors/project-connectors-view"
import { ProjectWebsiteBindingView } from "./agent-team/project-website-binding-view"
import { ProjectBrainView } from "./project-os/project-brain-view"
import { CompanyBrainView } from "./company-brain/company-brain-view"
import { CompanyConnectorsView } from "./connectors/company-connectors-view"
import { ResourceScopeBar } from "./project-os/resource-scope-bar"
import { ProjectApprovalsView } from "./approvals/project-approvals-view"
import { ProjectCampaignsView } from "./project-os/project-campaigns-view"
import { CampaignDetailView } from "./project-os/campaign-detail-view"
import { getProjectCampaignsState } from "@/lib/project-os"

function ProjectGuidelines({ org }: { org: Company }) {
  const [brand, setBrand] = React.useState<CompanyBrand | null>(null)
  React.useEffect(() => {
    void openBrand("demo", org.id, true).then(setBrand)
  }, [org.id])
  return brand ? <CompanyStudio org={org} uid="demo" company={brand} reopened /> : <LoadingState label="Loading Brand Kit" />
}

function Views({ org, projectId }: { org: Company; projectId?: string }) {
  const { view, setView } = useStore()
  const activeProject =
    (projectId ? org.projects.find((p) => p.id === projectId) : undefined) ?? org.projects[0]
  const activeProjectKey = activeProject?.id ?? ""
  const [brainSelection, setBrainSelection] = React.useState<{ key: string; scope: "project" | "company" } | null>(null)
  const [connectorsSelection, setConnectorsSelection] = React.useState<{
    key: string
    scope: "project" | "company"
  } | null>(null)
  const brainScope: "project" | "company" =
    brainSelection && brainSelection.key === activeProjectKey ? brainSelection.scope : "project"
  const setBrainScope = (scope: "project" | "company") =>
    setBrainSelection({ key: activeProjectKey, scope })
  const connectorsBaseScope: "project" | "company" =
    connectorsSelection && connectorsSelection.key === activeProjectKey
      ? connectorsSelection.scope
      : "project"
  const setConnectorsBaseScope = (scope: "project" | "company") =>
    setConnectorsSelection({ key: activeProjectKey, scope })
  switch (view) {
    case "home":
      return IS_RELEASE ? <HomeView /> : <AssistantHome />
    case "workspace":
      return <WorkspaceView />
    case "chats":
      return <ChatsView />
    case "campaigns":
      return IS_RELEASE || !activeProject ? (
        <CampaignsView />
      ) : (
        <ProjectCampaignsView
          org={org}
          project={activeProject}
          onOpenApprovals={() => setView("inbox")}
          onOpenSchedule={() => setView("schedule")}
          onOpenAssets={() => setView("assets")}
          onOpenHome={() => setView("home")}
        />
      )
    case "campaign": {
      if (IS_RELEASE || !activeProject) return <CampaignView />
      const firstCamp = getProjectCampaignsState(org.slug, activeProject.id).campaigns[0]
      if (!firstCamp) return <CampaignView />
      return (
        <CampaignDetailView
          org={org}
          project={activeProject}
          campaignId={firstCamp.id}
          onBack={() => setView("campaigns")}
          onOpenAssets={() => setView("assets")}
          onOpenSchedule={() => setView("schedule")}
          onOpenHome={() => setView("home")}
        />
      )
    }
    case "inbox":
      return IS_RELEASE || !activeProject ? (
        <InboxView />
      ) : (
        <ProjectApprovalsView org={org} project={activeProject} />
      )
    case "schedule":
      return activeProject ? (
        <ProjectScheduleView org={org} project={activeProject} />
      ) : null
    case "leads":
      return <LeadsView />
    case "conversations":
      return <ConversationsView />
    case "agents":
      return <AgentsView />
    case "workflows":
      return <WorkflowsView />
    case "connections":
    case "widget": {
      if (IS_RELEASE || !activeProject) {
        return view === "widget" ? <ChatWidgetView /> : <ConnectionsView />
      }
      const activeScope: "project" | "widget" | "company" =
        view === "widget" ? "widget" : connectorsBaseScope
      const options = [
        { id: "project", label: "Project Channels", testId: "resource-scope-project" },
        { id: "widget", label: "Website Chat", testId: "resource-scope-widget" },
        ...(org.canCreate
          ? [{ id: "company", label: "Company Base", testId: "resource-scope-company" }]
          : []),
      ] as const
      return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
          <ResourceScopeBar
            resourceLabel="Channels & Connectors"
            projectName={activeProject.name}
            companyName={org.name}
            value={activeScope}
            options={options}
            onChange={(next) => {
              const typed = next as "project" | "widget" | "company"
              if (typed === "widget") {
                if (view !== "widget") setView("widget")
              } else {
                setConnectorsBaseScope(typed)
                if (view === "widget") setView("connections")
              }
            }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {activeScope === "company" ? (
              <CompanyConnectorsView org={org} />
            ) : activeScope === "widget" ? (
              <ProjectWebsiteBindingView
                org={org}
                project={activeProject}
                onOpenConversations={() => setView("conversations")}
                onOpenLeads={() => setView("leads")}
              />
            ) : (
              <ProjectConnectorsView
                org={org}
                project={activeProject}
                onOpenAccount={() => setView("account")}
              />
            )}
          </div>
        </div>
      )
    }
    case "overview":
      return <ProjectOverview onNavigateView={setView} />
    case "attached-assets":
    case "assets":
    case "company-assets":
      if (IS_RELEASE) return null
      if (!activeProject) return <ProjectLibrary />
      return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
          <ResourceScopeBar
            resourceLabel="Assets"
            projectName={activeProject.name}
            companyName={org.name}
            value={view === "company-assets" ? "company" : "project"}
            onChange={(next) => setView(next === "company" ? "company-assets" : "assets")}
          />
          <div className="min-h-0 flex-1 overflow-hidden">
            <ProjectLibrary />
          </div>
        </div>
      )
    case "brand":
      if (IS_MOCK) return <ProjectGuidelines key={org.id} org={org} />
      if (IS_RELEASE || !activeProject) return <BrandKitView />
      return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
          <ResourceScopeBar
            resourceLabel="Brand Kit"
            projectName={activeProject.name}
            companyName={org.name}
            value="project"
            onChange={(next) => {
              if (next === "company") {
                navigateWorkspaceClient(`/${org.slug}?section=brand`)
              }
            }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <BrandKitView />
          </div>
        </div>
      )
    case "knowledge": {
      if (IS_RELEASE || !activeProject) return <BrainView />
      const brainScopeSwitch = (
        <div
          role="tablist"
          aria-label="Brain scope"
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border-strong/70 bg-muted/45 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={brainScope === "project"}
            data-testid="resource-scope-project"
            onClick={() => setBrainScope("project")}
            className={
              brainScope === "project"
                ? "inline-flex h-7 cursor-pointer items-center rounded-md bg-card px-2.5 text-[12px] font-medium text-foreground shadow-2xs"
                : "inline-flex h-7 cursor-pointer items-center rounded-md px-2.5 text-[12px] font-medium text-muted-foreground hover:text-foreground"
            }
          >
            This Project
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={brainScope === "company"}
            data-testid="resource-scope-company"
            onClick={() => setBrainScope("company")}
            className={
              brainScope === "company"
                ? "inline-flex h-7 cursor-pointer items-center rounded-md bg-card px-2.5 text-[12px] font-medium text-foreground shadow-2xs"
                : "inline-flex h-7 cursor-pointer items-center rounded-md px-2.5 text-[12px] font-medium text-muted-foreground hover:text-foreground"
            }
          >
            Company Base
          </button>
        </div>
      )
      return brainScope === "company" ? (
        <CompanyBrainView org={org} scopeSwitch={brainScopeSwitch} />
      ) : (
        <ProjectBrainView org={org} project={activeProject} scopeSwitch={brainScopeSwitch} />
      )
    }
    case "website-agents":
      return <WebsiteAgentsView />
    case "account":
      return <AccountView />
    case "browser":
      return <BrowserSoon />
    case "project-settings":
      return <ProjectSettingsView />
  }
}

/** Browser QA is not wired to real data yet (see views/browser.tsx), so it is not a working screen. */
function BrowserSoon() {
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          Soon
        </span>
        <p className="mt-3 text-[15px] font-medium">Browser QA is coming soon</p>
        <p className="mt-1 max-w-sm text-[13.5px] text-muted-foreground">
          Inky will check your landing page and test the sign-up form in a headless browser.
        </p>
      </div>
    </div>
  )
}

/** Mock mode: the first goal typed in /onboarding starts the prototype's Chief interview. */
function OnboardingHandoff() {
  const { startCampaign } = useStore()
  React.useEffect(() => {
    const prompt = window.sessionStorage.getItem(PROMPT_KEY)
    if (!prompt) return
    window.sessionStorage.removeItem(PROMPT_KEY)
    startCampaign(prompt)
  }, [startCampaign])
  return null
}

const verifiedAppOrgKeys = new Set<string>()

export default function ProjectApp({
  org,
  orgs = [org],
  projectId,
}: {
  org: Company
  orgs?: Company[]
  projectId?: string
}) {
  const router = useRouter()
  const { user, signedIn, loading } = useSession()
  const readyKey = user?.id ? `${user.id}:${org.id}` : null
  // Signed in: is there a project, and is it set up? (onboarding_state RPC)
  const onboarding = useOnboardingState(!IS_MOCK && signedIn)
  const [finishLater] = React.useState(
    () => typeof window !== "undefined" && window.sessionStorage.getItem(FINISH_LATER_KEY) === "1",
  )
  const target =
    onboarding.state && !onboarding.error
      ? IS_RELEASE
        ? releaseGuard(onboarding.state) === "app"
          ? "app"
          : "project"
        : guardTarget(onboarding.state, finishLater)
      : null
  const step = typeof target === "object" && target ? (target.kind === "app" ? "app" : target.step) : target
  const workspaceId = onboarding.state?.workspaceId

  React.useEffect(() => {
    if (IS_MOCK || !signedIn || !step || step === "app") return
    const legacy = () => {
      const after = safeAfterHash(window.location.hash)
      if (after) window.sessionStorage.setItem(AFTER_ONBOARDING_KEY, after)
      router.replace(step === "project" ? "/onboarding" : `/onboarding?step=${step}`)
    }
    const project = workspaceId ? org.projects.find((p) => p.id === workspaceId) : undefined
    const client = !IS_RELEASE && project && /^(owner|admin)$/i.test(project.role) ? getClient() : null
    if (!client || !project) {
      legacy()
      return
    }
    let live = true
    void (async () => {
      try {
        const meta = await entryMeta(project.id)
        if (!live) return
        if (meta?.created_from === "rr-entry") {
          location.replace(`/${org.slug}?new=1&resume=${project.id}`)
          return
        }
        legacy()
      } catch {
        if (live) legacy()
      }
    })()
    return () => {
      live = false
    }
  }, [signedIn, step, router, workspaceId, org.slug, org.projects])

  React.useEffect(() => {
    if (!loading && !signedIn) {
      verifiedAppOrgKeys.clear()
      return
    }
    if (readyKey && step === "app") {
      verifiedAppOrgKeys.add(readyKey)
    }
  }, [loading, signedIn, readyKey, step])

  if (!IS_MOCK && onboarding.error)
    return (
      <div className="grid min-h-dvh place-content-center gap-4 text-center" role="alert">
        <p>We couldn&apos;t check your project setup.</p>
        <button className="text-primary" onClick={onboarding.reload}>
          Try again
        </button>
      </div>
    )
  if (!IS_MOCK && !loading && !signedIn) return <OpeningWorkspace />;

  const alreadyVerified = Boolean(readyKey && verifiedAppOrgKeys.has(readyKey))
  const contentReady = IS_MOCK || (!loading && (step === "app" || (alreadyVerified && step === null)))

  return (
    <CompanyContext.Provider value={org}>
      <StoreProvider>
        {IS_MOCK && <OnboardingHandoff />}
        <AppShell org={org} orgs={orgs} projectId={projectId}>
          {contentReady ? (
            <Views org={org} projectId={projectId} />
          ) : (
            <LoadingState label="Loading project" size="page" />
          )}
        </AppShell>
      </StoreProvider>
    </CompanyContext.Provider>
  )
}
