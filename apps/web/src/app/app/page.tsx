"use client"

import { LoadingState } from "../../components/ui/loading-state"
import { useEffect, useRef, useState } from "react"
import {
  OpeningWorkspace as Loading,
  WORKSPACE_NAVIGATE_EVENT,
  navigateWorkspaceClient,
} from "../../components/loading-overlay"
import dynamic from "next/dynamic"
import Image from "next/image"
import { ArrowRight, Building2, ChevronDown, Layers, Plus } from "lucide-react"
import { AccountDropdown } from "@/components/shell/dashboard-frame"
import { CompanyMark } from "@/components/shell/company-mark"
import { useCompanyBrandMarks } from "@/lib/company-brand-mark"
import { isDemoOnboarded, useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"
import { directory, activate } from "@/lib/data/entry"
import { matchPath, type Company } from "@/lib/entry-path"
import { formatDocumentTitle } from "@/lib/product-seo"
import { openBrand, type CompanyBrand } from "@/components/onboarding/company-brand"
import { CreateCompany } from "@/components/onboarding/create-company"
import { isBfcacheRestore, planAppRoute, PROJECT_SWITCH_KEY, type EntryView } from "@/lib/entry-page"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dashboard } from "@/components/shell/dashboard"
import { AssistantHome } from "@/components/assistant/home"
import { PersonalProvider, useAssistant } from "@/components/assistant/state"
import { CompanyOverviewView } from "@/components/content-os/company-overview-view"

const ProjectApp = dynamic(() => import("@/components/project-app"), {
  loading: () => <LoadingState label="Loading project" size="page" />,
})
const Intake = dynamic(() => import("@/components/onboarding/intake"), {
  loading: () => <LoadingState label="Loading setup" size="page" />,
})
const CompanyGuidelines = dynamic(
  () => import("@/components/onboarding/brand/company-studio").then(m => m.CompanyStudio),
  { loading: () => <LoadingState label="Loading company Brand Kit" size="page" /> },
)
const CompanyLibrary = dynamic(
  () => import("@/components/views/project-library").then((m) => m.CompanyLibrary),
  {
    loading: () => <LoadingState label="Loading company assets" size="page" />,
  },
)


export default function Entry() {
  const { user, loading } = useSession()
  const uid = IS_MOCK ? "demo" : user?.id
  const [mockReady, setMockReady] = useState(!IS_MOCK)

  useEffect(() => {
    if (!IS_MOCK) return
    if (!isDemoOnboarded()) {
      location.replace("/onboarding")
      return
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage onboarding gate is only readable after mount
    setMockReady(true)
  }, [])

  useEffect(() => {
    if (loading || uid) return
    location.replace("/sign-in?next=" + encodeURIComponent(location.pathname + location.search + location.hash))
  }, [loading, uid])
  if (loading || !uid || !mockReady) return <Loading />
  return <EntryForUser key={uid} uid={uid} />
}

function returningToSetup() {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
  return navigation?.type === "back_forward" || window.history.state?.restoredSetup === true
}

const brandMemoryCache = new Map<string, CompanyBrand | null>()

function readIsBrandSection(): boolean {
  if (typeof window === "undefined") return false
  const params = new URLSearchParams(location.search)
  return params.get("brand") === "1" || params.get("section") === "brand"
}

function CompanyEntry({uid, org, orgs, children}: {uid:string; org:Company; orgs:Company[]; children:React.ReactNode}) {
  const [reopened, setReopened] = useState<boolean>(() => readIsBrandSection())
  const cacheKey = `${uid}:${org.id}:${reopened ? "edit" : "init"}`
  const [brand, setBrand] = useState<CompanyBrand | null | undefined>(() =>
    brandMemoryCache.has(cacheKey) ? brandMemoryCache.get(cacheKey) : undefined,
  )
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const syncBrandFlag = () => {
      const next = readIsBrandSection()
      setReopened((prev) => (prev === next ? prev : next))
    }
    window.addEventListener("popstate", syncBrandFlag)
    window.addEventListener(WORKSPACE_NAVIGATE_EVENT, syncBrandFlag)
    return () => {
      window.removeEventListener("popstate", syncBrandFlag)
      window.removeEventListener(WORKSPACE_NAVIGATE_EVENT, syncBrandFlag)
    }
  }, [])

  useEffect(() => {
    let live = true
    const editing = reopened || (!returningToSetup() && new URLSearchParams(location.search).get("step") === "kit")
    const key = `${uid}:${org.id}:${editing ? "edit" : "init"}`
    if (!IS_MOCK && brandMemoryCache.has(key)) {
      const cached = brandMemoryCache.get(key)
      queueMicrotask(() => {
        if (live) setBrand(cached)
      })
      return () => {
        live = false
      }
    }
    openBrand(uid, org.id, editing).then(result => {
      if (!live) return
      brandMemoryCache.set(key, result)
      if (!result && new URLSearchParams(location.search).has("step")) {
        window.history.replaceState(window.history.state, "", "/" + org.slug)
      }
      setBrand(result)
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [org.id, org.slug, uid, reopened])

  if (failed) return <div role="alert" className="p-8">We couldn’t open your Brand Kit. <Button onClick={() => location.reload()}>Try again</Button> <Button onClick={() => { setBrand(null); setFailed(false) }}>Continue to home</Button></div>
  if (brand === undefined && !reopened) {
    return (
      <PersonalProvider key={[uid, org.id, ""].join(":")} org={org} project={null} home>
        <Dashboard org={org} orgs={orgs} assets={<CompanyLibrary org={org} />}>
          <LoadingState label="Loading workspace" size="page" />
        </Dashboard>
      </PersonalProvider>
    )
  }
  if (brand === null) return children
  if (!reopened && brand) return <Intake org={org} uid={uid} company={brand} />
  return (
    <PersonalProvider key={[uid, org.id, "brand"].join(":")} org={org} project={null} home={false}>
      <Dashboard org={org} orgs={orgs} assets={<CompanyLibrary org={org} />} brandKit>
        {brand ? <CompanyGuidelines org={org} uid={uid} company={brand} reopened /> : <LoadingState label="Loading company Brand Kit" size="page" />}
      </Dashboard>
    </PersonalProvider>
  )
}

function CompanyHome({ org }: { org: Company }) {
  const assistant = useAssistant()
  return assistant ? <AssistantHome /> : <CompanyOverviewView org={org} onNavigateCompany={navigateWorkspaceClient} />
}

function EntryForUser({ uid }: { uid: string }) {
  const [view, setView] = useState<EntryView>()
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState("")
  const orgsRef = useRef<Company[] | null>(null)
  const currentProjectRef = useRef<string | undefined>(undefined)
  const switchedRef = useRef<string | null>(null)
  const brandMarks = useCompanyBrandMarks(view?.orgs ?? [])
  useEffect(() => {
    let live = true
    const block = () =>
      setView({ orgs: [], error: "Another tab switched projects. Reopen this project to continue." })
    const changed = (e: StorageEvent) => {
      if (e.key !== PROJECT_SWITCH_KEY || !e.newValue || e.newValue === currentProjectRef.current) return
      switchedRef.current = e.newValue
      if (currentProjectRef.current) block()
    }

    const resolveFromOrgs = async (orgs: Company[], synchronousSwitch = false) => {
      try {
        const { pathname, hash, search: searchStr } = location
        const q = new URLSearchParams(searchStr)
        if (pathname === "/app") {
          const route = planAppRoute({ orgs, search: searchStr, hash, release: IS_RELEASE, mock: IS_MOCK })
          if (route.kind === "redirect") {
            if (synchronousSwitch && !route.href.startsWith("/onboarding")) {
              navigateWorkspaceClient(route.href)
              return
            }
            location.replace(route.href)
            return
          }
          if (route.kind === "replace") {
            window.history.replaceState(null, "", route.href)
            currentProjectRef.current = route.view.project
            setView(route.view)
            return
          }
          currentProjectRef.current = route.view.project
          setView(route.view)
          return
        }
        const matched = matchPath(orgs, pathname)
        if (!matched && (q.get("new") === "1" || q.has("step") || q.get("brand") === "1")) {
          if (synchronousSwitch) {
            navigateWorkspaceClient("/app")
            return
          }
          location.replace("/app")
          return
        }
        if (!matched) throw Error("This address doesn’t exist or you don’t have access.")
        const { org, project } = matched
        if (!project) {
          if (!IS_MOCK && q.get("new") === "1" && returningToSetup()) {
            const { readSetup } = await import("@/components/onboarding/resume-entry")
            const draft = await readSetup<{ workspace?: string; resumeId?: string }>(uid, org.id).catch(() => null)
            if (!live) return
            const resume = q.get("resume")
            if (!draft || (resume && draft.workspace !== resume && draft.resumeId !== resume)) {
              location.replace("/" + org.slug)
              return
            }
          }
          currentProjectRef.current = undefined
          setView({ orgs, org, start: q.get("new") === "1" && org.canCreate && !IS_RELEASE })
          return
        }
        if (switchedRef.current && switchedRef.current !== project.id) return block()
        if (synchronousSwitch) {
          currentProjectRef.current = project.id
          setView({ orgs, org, project: project.id })
          if (!project.active && !IS_MOCK) {
            void activate(project.id).catch(() => {
              /* non-blocking background activation */
            })
          }
          return
        }
        if (!project.active && !IS_MOCK) {
          await activate(project.id)
          if (!live) return
          if (switchedRef.current && switchedRef.current !== project.id) return block()
        }
        if (!live) return
        currentProjectRef.current = project.id
        setView({ orgs, org, project: project.id })
      } catch (err) {
        if (live) setView({ orgs: [], error: (err as Error).message })
      }
    }

    const onClientNavigate = () => {
      if (!live || !orgsRef.current) return
      void resolveFromOrgs(orgsRef.current, true)
    }

    window.addEventListener("storage", changed)
    window.addEventListener("popstate", onClientNavigate)
    window.addEventListener(WORKSPACE_NAVIGATE_EVENT, onClientNavigate)

    void (async () => {
      try {
        const orgs = orgsRef.current ?? (await directory(uid))
        if (!live) return
        orgsRef.current = orgs
        await resolveFromOrgs(orgs, false)
      } catch (err) {
        if (live) setView({ orgs: [], error: (err as Error).message })
      }
    })()

    return () => {
      live = false
      window.removeEventListener("storage", changed)
      window.removeEventListener("popstate", onClientNavigate)
      window.removeEventListener(WORKSPACE_NAVIGATE_EVENT, onClientNavigate)
    }
  }, [uid, retry])
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (!isBfcacheRestore(e)) return
      // Reloading a bfcache entry loses the browser's back_forward navigation type.
      const query = new URLSearchParams(location.search)
      if (query.get("new") === "1" || query.has("step")) {
        window.history.replaceState({ ...window.history.state, restoredSetup: true }, "", location.href)
      }
      location.reload()
    }
    window.addEventListener("pageshow", restored)
    return () => window.removeEventListener("pageshow", restored)
  }, [])
  useEffect(() => {
    if (typeof document === "undefined" || !view) return
    if (view.project && view.org) return
    if (view.org && !IS_RELEASE && !view.start) return
    if (view.create) {
      document.title = formatDocumentTitle(["New company"])
    } else if (view.start && view.org) {
      document.title = formatDocumentTitle(["New project", view.org.name])
    } else if (view.org) {
      document.title = formatDocumentTitle(["Projects", view.org.name])
    } else {
      document.title = formatDocumentTitle(["Your companies"])
    }
  }, [view])
  if (!view) return <Loading />
  if (view.create) return <CreateCompany uid={uid} orgs={view.orgs} onReady={(orgs, org) => setView({ orgs, org })} />
  const live = !IS_RELEASE
  if (view.project && view.org) {
    const app = <ProjectApp org={view.org} orgs={view.orgs} projectId={view.project} />
    return live ? (
      <PersonalProvider
        key={[uid, view.org.id, view.project].join(":")}
        org={view.org}
        project={view.project}
        home
      >
        {app}
      </PersonalProvider>
    ) : app
  }
  if (view.start && view.org) return <Intake org={view.org} uid={uid} resumeId={new URLSearchParams(location.search).get('resume') || undefined} />
  const { org, orgs } = view
  if (org && !IS_RELEASE) {
    const dashboard = (
      <Dashboard org={org} orgs={orgs} assets={<CompanyLibrary org={org} />}>
        <CompanyHome org={org} />
      </Dashboard>
    )
    const personal = live ? (
      <PersonalProvider key={[uid, org.id, ""].join(":")} org={org} project={null} home>
        {dashboard}
      </PersonalProvider>
    ) : dashboard
    return live && org.canCreate ? <CompanyEntry key={org.id} org={org} orgs={orgs} uid={uid}>{personal}</CompanyEntry> : personal
  }
  const items = org
    ? org.projects.map((p) => ({ ...p, href: "/" + org.slug + "/" + p.slug, caption: p.role }))
    : orgs.map((o) => ({
        ...o,
        href: "/" + o.slug,
        caption: o.projects.length + " project" + (o.projects.length === 1 ? "" : "s"),
      }))
  const visible = items.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()))
  const create = org
    ? IS_RELEASE ? "/onboarding?new=1" : "/" + org.slug + "?new=1"
    : IS_MOCK ? "/onboarding" : "/app?create=1"
  return (
    <div className="min-h-dvh bg-[#fbfaf9]">
      <header className="border-b bg-white">
        <div className="mx-auto flex h-17 max-w-6xl items-center justify-between gap-4 px-5">
          <a href="/">
            <Image
              src="/brand-kit/files/horizontal-light.svg"
              loading="eager"
              width={178}
              height={26}
              alt="RevenuesRocket.ai"
              unoptimized
            />
          </a>
          {IS_MOCK ? (
            <span className="text-sm">Local demo</span>
          ) : (
            <AccountDropdown />
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-12 sm:py-20">
        {org && (
          <a
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
            href="/app?companies=1"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                e.preventDefault()
                navigateWorkspaceClient("/app?companies=1")
              }
            }}
          >
            <Building2 size={16} />
            All companies
            <ChevronDown size={14} />
          </a>
        )}
        {view.error ? (
          <div role="alert" className="mt-14 text-center">
            <h1 className="text-xl font-semibold">{view.error}</h1>
            <div className="mt-5 flex justify-center gap-4">
              <Button
                onClick={() => {
                  setView(undefined)
                  setRetry((n) => n + 1)
                }}
              >
                Retry
              </Button>
              <Button variant="outline" asChild>
                <a href="/app">My companies</a>
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-5">
              <div className="min-w-0">
                <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere">
                  {org?.name ?? "Your companies"}
                </h1>
                <p className="mt-2 text-muted-foreground">
                  {org
                    ? items.length
                      ? "Choose a project to open its workspace."
                      : "Create your first project to meet your AI team."
                    : "Choose a company to open its workspace."}
                </p>
              </div>
              {(org ? org.canCreate : !IS_RELEASE) && (
                <Button asChild className="h-11 rounded-full px-5">
                  <a href={create}>
                    <Plus />
                    {org ? "New project" : "New company"}
                  </a>
                </Button>
              )}
            </div>
            {items.length > 5 && (
              <Input
                className="mt-6 h-11 max-w-md bg-white"
                type="search"
                placeholder={org ? "Find a project" : "Find a company"}
                aria-label="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((i) => (
                <a
                  key={i.id}
                  href={i.href}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault()
                      navigateWorkspaceClient(i.href)
                    }
                  }}
                  className="group rounded-2xl border bg-white p-6 shadow-xs transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="mb-8 flex items-center justify-between">
                    {org ? (
                      <Layers className="text-primary" />
                    ) : (
                      <CompanyMark
                        name={i.name}
                        logoUrl={brandMarks[i.id]?.logoUrl ?? ("logoUrl" in i ? i.logoUrl : undefined)}
                        color={brandMarks[i.id]?.color ?? ("color" in i ? i.color : undefined)}
                        size="lg"
                      />
                    )}
                    <ArrowRight className="size-5 text-faint group-hover:text-primary" />
                  </div>
                  <h2 className="text-lg font-semibold wrap-anywhere">{i.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">{i.caption}</p>
                </a>
              ))}
            </div>
            {!visible.length && (
              <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
                {items.length ? (
                  "No matches. Try another name."
                ) : org?.canCreate ? (
                  <a href={create} className="text-primary">
                    + Create a project
                  </a>
                ) : (
                  "You haven’t been assigned to any projects yet."
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
