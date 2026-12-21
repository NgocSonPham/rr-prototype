"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { refreshWebsiteAgent, type WebsiteAgentData } from "@/lib/data/website-agents"
import { useInstallationObservation } from "@/lib/data/website-installation"
import { saveWebsite, type WidgetPatch } from "@/lib/data/websites"
import { exactWidgetOrigins } from "@/lib/widget-security/origins"
import { canEditContent, canEditGeneral } from "@/lib/project-settings"
import { AssistantNameField, PersonalityTab } from "../behaviour/personality"
import { PersonalityPractice } from "../behaviour/personality-practice"
import { usePersonality } from "../behaviour/use-personality"
import { hashSection, useWebsiteHash, type WebsiteRoute } from "../routes"
import { Btn } from "../ui"
import { PanelSection } from "../shell/panel-section"
import { WorkspaceLayout } from "../shell/workspace-layout"
import { LookPreview } from "./look-preview"
import { lookDirty, lookFromSite, lookPatch, type LookDraft } from "./logic"
import { AdvancedSection, DailyLimitCard, DomainsSection, InstallSection, LIMIT_INPUT, LookSaveBar, LookSection, type SaveState } from "./sections"

const TABS = [
  { id: "look", label: "Look" },
  { id: "personality", label: "Personality" },
  { id: "install", label: "Install" },
  { id: "domains", label: "Domains" },
  { id: "advanced", label: "Advanced" },
] as const
type Tab = (typeof TABS)[number]["id"]

type Status = { state: SaveState; error?: string }
const IDLE: Status = { state: "idle" }

/** A settings tab the person can read but not change: its controls are disabled, with this note on top. */
function ReadOnly({ when, note, children }: { when: boolean; note: string; children: React.ReactNode }) {
  if (!when) return children
  return (
    <fieldset disabled className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 [&_:disabled]:cursor-not-allowed [&_:disabled]:opacity-60">
      <p role="note" className="m-0 rounded-xl bg-muted px-3 py-2 text-[12.5px] text-muted-foreground">{note}</p>
      {children}
    </fieldset>
  )
}
const ADMIN_NOTE = "Only an owner or admin can change these settings."

/**
 * The Website tab: settings on the left, the real widget on the right.
 * Personality autosaves to the draft. Site settings apply at once when saved.
 */
export function WebsitesScreen({ data, go, connection }: { connection?: React.ReactNode; data: WebsiteAgentData; go?: (route: WebsiteRoute) => void }) {
  const source = data.demo ?? data.live
  const site = source?.site
  // Members restyle the chat (Look); where it shows, on/off and the limit are owner/admin settings.
  const canLook = !data.demo && canEditContent(data.role)
  const canSite = !data.demo && canEditGeneral(data.role)
  const scope = source ? { workspaceId: source.scope.workspaceId, agentId: source.scope.agentId, widgetId: site?.id ?? "" } : null
  const section = hashSection(useWebsiteHash())
  const tabs = TABS.filter(t => t.id === "look" || (t.id === "personality" ? !!source : !!site))
  const tab = tabs.find(t => t.id === section)?.id ?? "look"
  const personality = tab === "personality"
  const editor = usePersonality(source?.scope)
  function setTab(next: Tab) {
    window.location.hash = "#website-agents:website:" + next
  }
  const [status, setStatus] = React.useState<Record<string, Status>>({})
  const [draft, setDraft] = React.useState<LookDraft | null>(site ? lookFromSite(site) : null)
  const origins = site ? exactWidgetOrigins(site.allowed_patterns, site.allowed_origins) : []
  const check = useInstallationObservation(data.live?.site, origins[0])
  // The website belongs to this assistant, so visitors see the assistant's name
  // (api/widget/config.ts); the site's own name is only a fallback.
  const assistantName = data.agent.name.trim()
  const previewLook = React.useMemo(() => draft && { ...draft, name: assistantName || draft.name }, [draft, assistantName])

  // Optimistic copies of the instantly saved settings.
  const [domains, setDomains] = React.useState<string[]>(data.website.general.allowedDomains)
  const [enabled, setEnabled] = React.useState(data.website.status.widgetOn)
  const queue = React.useRef(Promise.resolve())

  function persist(section: string, patch: WidgetPatch, onFail?: () => void, onDone?: () => void) {
    if (!site) return
    setStatus((s) => ({ ...s, [section]: { state: "saving" } }))
    queue.current = queue.current.then(async () => {
      try {
        await saveWebsite(site, patch)
        await refreshWebsiteAgent()
        setStatus((s) => ({ ...s, [section]: { state: "saved" } }))
        onDone?.()
      } catch (error) {
        onFail?.()
        setStatus((s) => ({ ...s, [section]: { state: "error", error: error instanceof Error ? error.message : "Could not save. Try again." } }))
      }
    })
  }

  const saveLook = () => {
    if (!site || !draft) return
    const result = lookPatch(site, draft)
    if ("error" in result) return setStatus((s) => ({ ...s, look: { state: "error", error: result.error } }))
    if (Object.keys(result.patch).length) persist("look", result.patch)
  }

  // Keep Look edits in memory while Personality autosaves independently.
  const unsavedLook = !!site && !!draft && lookDirty(site, draft)

  const body = (
    <div className="@container flex flex-col gap-4">
      <div role="tablist" aria-label="Website settings" className="sticky -top-4 z-10 -mx-1 flex justify-between overflow-x-auto border-b bg-card @min-[410px]:justify-start">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" id={`site-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="site-panel"
            onClick={() => {
              document.getElementById("website-settings-body")?.scrollTo(0, 0)
              setTab(t.id)
            }}
            className={cn("min-h-11 border-b-2 px-1 text-[12px] @min-[345px]:px-1.5 @min-[345px]:text-[13px] @min-[410px]:px-3 font-medium whitespace-nowrap",
              tab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>
      {personality ? (
        <div id="site-panel" role="tabpanel" aria-labelledby="site-tab-personality" className="@container">
          <PersonalityTab editor={editor} />
        </div>
      ) : !site || !draft || !scope ? (
        <div id="site-panel" role="tabpanel" aria-labelledby="site-tab-look" className="flex flex-col gap-4">
          {data.live && <AssistantNameField data={data} readOnly={!canLook} />}
          {connection ?? <p>{data.error ?? "Connect a website to change its appearance."}</p>}
        </div>
      ) : <>
          {/* Before the first publish, the next step is trying the draft, not installing. */}
          {!data.agent.live.version && (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-background px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-[1_1_240px]">Next, try your assistant in a practice chat, then publish it. Visitors see nothing until you publish and turn the chat on in Domains.</span>
              {go && <Btn className="h-11 px-4" onClick={() => go("test")}>Try it</Btn>}
            </div>
          )}
          {tab !== "look" && <DailyLimitCard workspaceId={scope.workspaceId} widgetId={site.id} cap={site.daily_cost_cap_usd} fallbackUsed={data.website.general.costUsed}
            onChange={tab === "advanced" || !canSite ? undefined : () => {
              setTab("advanced")
              requestAnimationFrame(() => document.getElementById(LIMIT_INPUT)?.focus())
            }} />}
          <div id="site-panel" role="tabpanel" aria-labelledby={`site-tab-${tab}`}>
            {tab === "install" && (
              <InstallSection snippet={data.website.install.snippets[0]?.code ?? ""}
                observation={data.demo ? { status: "observed", seenAt: "2026-12-15T00:00:00Z" } : check.observation} origin={origins[0]} refresh={canLook ? check.refresh : undefined} />
            )}
            {tab === "domains" && (
              <ReadOnly when={!canSite} note={ADMIN_NOTE}>
              <DomainsSection domains={domains} enabled={enabled} state={status.domains?.state ?? "idle"} error={status.domains?.error}
                onDomains={(next) => {
                  const before = domains
                  setDomains(next)
                  persist("domains", { allowed_patterns: next }, () => setDomains(before))
                }}
                onEnabled={(next) => {
                  const before = enabled
                  setEnabled(next)
                  persist("domains", { enabled: next }, () => setEnabled(before))
                }} />
              </ReadOnly>
            )}
            {tab === "look" && (
              <ReadOnly when={!canLook} note="Viewers can see the look but not change it.">
                <LookSection draft={draft} assistantName={assistantName} nameField={data.live && <AssistantNameField data={data} />}
                  setDraft={(next) => { setDraft(next); if (status.look) setStatus((s) => ({ ...s, look: IDLE })) }} />
              </ReadOnly>
            )}
            {tab === "advanced" && (
              <ReadOnly when={!canSite} note={ADMIN_NOTE}>
                <AdvancedSection cap={site.daily_cost_cap_usd} state={status.advanced?.state ?? "idle"}
                  error={status.advanced?.error} onSave={(value) => persist("advanced", { daily_cost_cap_usd: value })} />
              </ReadOnly>
            )}
          </div>
      </>}
    </div>
  )

  return (
    <div className="h-full min-h-0 bg-background p-3 md:p-4">
      <div className="h-full min-h-0 overflow-hidden rounded-xl border bg-card">
        <WorkspaceLayout
          id="website"
          label="Website sections"
          main="settings"
          columns={[
            {
              id: "settings", label: "Settings", defaultSize: 55, minSize: 360,
              children: (
                <PanelSection bodyId="website-settings-body"
                  footer={!personality && canLook && (tab === "look" || unsavedLook) && site && draft && (
                    <LookSaveBar site={site} draft={draft} onSave={saveLook} onDiscard={() => setDraft(lookFromSite(site))}
                      state={status.look?.state ?? "idle"} error={status.look?.error} />
                  )}>
                  {body}
                </PanelSection>
              ),
            },
            {
              id: "preview", label: personality ? "Practice chat" : "Preview", defaultSize: 45, minSize: 320, collapsible: true,
              children: personality ? <PersonalityPractice data={data} editor={editor} /> : (
                <PanelSection title="Live preview" description="The same chat your visitors see." bodyClassName="p-0 overflow-hidden"
                  footer={draft && (
                    <div className="flex min-h-11 items-center justify-end gap-2 text-[12.5px] text-muted-foreground">
                      <span>Chat button</span>
                      <span className="inline-flex h-11 items-center rounded-full px-4 text-[13px] font-medium text-white shadow-sm" style={{ backgroundColor: draft.color }}>
                        {draft.showLauncherLabel && draft.launcherLabel.trim() || <span role="img" aria-label="Open chat">✦</span>}
                      </span>
                    </div>
                  )}>
                  {scope?.widgetId && previewLook ? (
                    <LookPreview scope={scope} look={previewLook} reactionsEnabled={site?.reactions_enabled ?? false} />
                  ) : (
                    <p className="m-0 p-4 text-[13px] text-muted-foreground">The preview appears once a website is connected.</p>
                  )}
                </PanelSection>
              ),
            },
          ]}
        />
      </div>
    </div>
  )
}
