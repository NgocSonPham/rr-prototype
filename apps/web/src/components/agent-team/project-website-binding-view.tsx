"use client"

import * as React from "react"
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  GlobeIcon,
  MessagesSquareIcon,
  ShieldCheckIcon,
  UsersIcon,
  XIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { useCocoWebsites, type CocoWebsiteProfile } from "./coco-websites-store"

const STORAGE_PREFIX = "rr.project.websites.v1."

type WebsiteBindingMap = Record<string, boolean>

const memoryCache = new Map<string, WebsiteBindingMap>()
const serverSnapshot: WebsiteBindingMap = {}
const listeners = new Map<string, Set<() => void>>()

function bindingKey(orgSlug: string, projectId: string): string {
  return `${orgSlug}:${projectId}`
}

function notify(key: string): void {
  const set = listeners.get(key)
  if (!set) return
  for (const fn of set) fn()
}

function readWebsiteBindings(orgSlug: string, projectId: string): WebsiteBindingMap {
  const key = bindingKey(orgSlug, projectId)
  const cached = memoryCache.get(key)
  if (cached) return cached

  let loaded: WebsiteBindingMap = {}
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`)
      if (raw) {
        const parsed = JSON.parse(raw) as unknown
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          loaded = parsed as WebsiteBindingMap
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }
  memoryCache.set(key, loaded)
  return loaded
}

export function toggleProjectWebsiteBinding(
  orgSlug: string,
  projectId: string,
  profileId: string,
  currentlyBound: boolean,
): boolean {
  const key = bindingKey(orgSlug, projectId)
  const current = readWebsiteBindings(orgSlug, projectId)
  const nextVal = !currentlyBound
  const next: WebsiteBindingMap = { ...current, [profileId]: nextVal }
  memoryCache.set(key, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(next))
    } catch {
      /* ignore quota */
    }
  }
  notify(key)
  return nextVal
}

export function resetProjectWebsiteBindingsForTests(orgSlug?: string, projectId?: string): void {
  if (orgSlug && projectId) {
    const key = bindingKey(orgSlug, projectId)
    memoryCache.delete(key)
    notify(key)
    return
  }
  memoryCache.clear()
}

export function useProjectWebsiteBindings(orgSlug: string, projectId: string): WebsiteBindingMap {
  const key = bindingKey(orgSlug, projectId)
  return React.useSyncExternalStore(
    React.useCallback(
      (cb) => {
        let set = listeners.get(key)
        if (!set) {
          set = new Set()
          listeners.set(key, set)
        }
        set.add(cb)
        return () => {
          set?.delete(cb)
        }
      },
      [key],
    ),
    () => readWebsiteBindings(orgSlug, projectId),
    () => serverSnapshot,
  )
}

export function isWebsiteProfileBound(
  bindings: WebsiteBindingMap,
  profile: CocoWebsiteProfile,
  index: number,
): boolean {
  if (Object.prototype.hasOwnProperty.call(bindings, profile.id)) {
    return Boolean(bindings[profile.id])
  }
  // Bind WorkOptional.ai (first seeded profile) by default
  return index === 0 || /workoptional/i.test(profile.name)
}

function websiteStatusMeta(status: CocoWebsiteProfile["status"]): {
  label: string
  dot: string
  badge: string
} {
  if (status === "live") {
    return {
      label: "Live",
      dot: "bg-emerald-500",
      badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    }
  }
  if (status === "paused") {
    return {
      label: "Paused",
      dot: "bg-amber-500",
      badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    }
  }
  return {
    label: "Draft",
    dot: "bg-muted-foreground",
    badge: "bg-muted text-muted-foreground",
  }
}

export function ProjectWebsiteBindingView({
  org,
  project,
  onOpenConversations,
  onOpenLeads,
}: {
  org: Company
  project: EntryProject
  onOpenConversations?: () => void
  onOpenLeads?: () => void
}) {
  const canEdit = org.canCreate || ["owner", "admin"].includes(project.role)
  const websites = useCocoWebsites(org.slug)
  const bindings = useProjectWebsiteBindings(org.slug, project.id)
  const [notice, setNotice] = React.useState<string | null>(null)

  const boundProfiles = websites.filter((w, i) => isWebsiteProfileBound(bindings, w, i))

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Project Website Chat",
      tab: "Coco Profile Bindings",
      entityId: project.id,
      entityTitle: project.name,
      summary: `${boundProfiles.length} of ${websites.length} Coco Website Profiles bound to ${project.name} (${boundProfiles.map((p) => p.name).join(", ") || "none"}).`,
      highlights: [
        `${boundProfiles.length} bound`,
        "Managed in Coco Website Studio",
      ],
    })
    return () => clearPinScreenContext()
  }, [project.id, project.name, boundProfiles, websites.length])

  return (
    <section
      data-testid="project-website-binding"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Fixed Top Header */}
      <header className="shrink-0 border-b border-border/85 bg-card px-5 py-4 lg:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[18px] font-semibold tracking-tight text-foreground">Website chat</h1>
              <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground">
                {boundProfiles.length} bound to {project.name}
              </span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Route Coco Website Assistant visitor conversations and consented leads into this project.
            </p>
          </div>

          <a
            href={`/${org.slug}?section=agents&agent=coco`}
            data-testid="open-coco-studio-header-link"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[12.5px] font-semibold text-background transition-opacity hover:opacity-90"
          >
            Open in Coco Website Studio
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        {notice && (
          <div
            role="status"
            data-testid="project-website-notice"
            className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-border-strong/75 bg-muted/40 px-3 py-2 text-[12px] text-foreground"
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              {notice}
            </span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-5 lg:p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Architecture Banner */}
          <div
            data-testid="coco-binding-architecture-banner"
            className="flex items-start gap-3 rounded-xl border border-border-strong/75 bg-card px-4 py-3.5 text-[12.5px] text-muted-foreground shadow-2xs"
          >
            <span className="mt-0.5 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
              <AgentArt id="coco" size={28} />
            </span>
            <p className="leading-relaxed">
              Website chat widgets are designed and managed once inside{" "}
              <strong className="font-semibold text-foreground">Coco -&gt; Channels -&gt; Website</strong>. Bind a
              Website Profile below to route its visitor conversations and leads directly into{" "}
              <strong className="font-semibold text-foreground">{project.name}</strong>.
            </p>
          </div>

          {/* Live Routing Preview Card */}
          <section
            data-testid="website-routing-preview"
            className="flex flex-col gap-3 rounded-xl border border-border-strong/75 bg-card p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <MessagesSquareIcon className="size-4 text-primary" aria-hidden="true" />
                Visitor chats
              </span>
              <ArrowRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <button
                type="button"
                onClick={onOpenConversations}
                className="cursor-pointer rounded-md bg-muted px-2 py-0.5 font-medium text-foreground hover:bg-muted/80"
              >
                Project Customer Conversations
              </button>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <UsersIcon className="size-4 text-emerald-600" aria-hidden="true" />
                Consented leads
              </span>
              <ArrowRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <button
                type="button"
                onClick={onOpenLeads}
                className="cursor-pointer rounded-md bg-muted px-2 py-0.5 font-medium text-foreground hover:bg-muted/80"
              >
                Project Leads CRM (with consent_at)
              </button>
            </div>
          </section>

          {/* Coco Multi-Website Profiles List */}
          <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
              <div>
                <h2 className="text-[14px] font-semibold text-foreground">
                  Coco Website Profiles ({websites.length})
                </h2>
                <p className="text-[12px] text-muted-foreground">
                  Select which website widgets feed conversations and leads into {project.name}.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <ShieldCheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                {canEdit ? "Admin · Can bind" : "Read-only"}
              </span>
            </div>

            <ul className="divide-y divide-border/80">
              {websites.map((profile, idx) => {
                const isBound = isWebsiteProfileBound(bindings, profile, idx)
                const sMeta = websiteStatusMeta(profile.status)
                return (
                  <li
                    key={profile.id}
                    data-testid={`project-website-row-${profile.id}`}
                    className="flex flex-col gap-3.5 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span
                        style={{ backgroundColor: profile.look.accentColor }}
                        className="grid size-9 shrink-0 place-items-center rounded-lg text-white shadow-2xs"
                        aria-hidden="true"
                      >
                        <GlobeIcon className="size-4" strokeWidth={1.85} />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-semibold text-foreground">{profile.name}</span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                              sMeta.badge,
                            )}
                          >
                            <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                            {sMeta.label}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                            Tone: {profile.personality.preset}
                          </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                          {profile.domains.length > 0 ? (
                            profile.domains.map((domain) => (
                              <span
                                key={domain}
                                className="rounded border border-border/80 bg-muted/35 px-1.5 py-0.5 font-mono text-[11px] text-foreground/85"
                              >
                                {domain}
                              </span>
                            ))
                          ) : (
                            <span>No domains configured yet</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={`/${org.slug}?section=agents&agent=coco`}
                        data-testid={`open-coco-studio-btn-${profile.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        Open in Coco Studio
                        <ArrowUpRightIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                      </a>

                      <div className="flex items-center gap-2.5">
                        <span className="text-[12px] font-medium text-muted-foreground">
                          {isBound ? "Bound to this project" : "Not bound"}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isBound}
                          aria-label={`Bind ${profile.name} to ${project.name}`}
                          data-testid={`project-website-toggle-${profile.id}`}
                          disabled={!canEdit}
                          onClick={() => {
                            const next = toggleProjectWebsiteBinding(
                              org.slug,
                              project.id,
                              profile.id,
                              isBound,
                            )
                            setNotice(
                              next
                                ? `Bound ${profile.name} to ${project.name}.`
                                : `Unbound ${profile.name} from ${project.name}.`,
                            )
                          }}
                          className={cn(
                            "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                            isBound
                              ? "border-foreground bg-foreground"
                              : "border-border-strong bg-border-strong/75",
                            !canEdit && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <span
                            className={cn(
                              "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                              isBound ? "translate-x-4.5" : "translate-x-0.5",
                            )}
                          />
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </div>
    </section>
  )
}
