"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import type { QaVersion } from "@/lib/website-agent/qa/types"
import { PracticeBadge, PracticeChat } from "../practice-chat"
import { KnowledgeSwitch } from "../knowledge-switch"
import { hashSection, useWebsiteHash, websiteHash } from "../routes"
import { PanelSection } from "../shell/panel-section"
import { Skeleton, SkeletonCard, SkeletonText } from "../shell/skeleton"
import { WorkspaceLayout } from "../shell/workspace-layout"
import { useBehaviour, type BehaviourApi } from "./api"
import { HandoffTab } from "./handoff"
import { RulesTab } from "./rules"

type TabId = "rules" | "handoff"

/**
 * Behaviour: how the assistant talks (personality), what it does in given
 * situations (rules) and when it hands a visitor to a person. Every change
 * goes to the draft; the practice chat beside it answers from that draft.
 */
export function BehaviourScreen({ data }: { data: WebsiteAgentData }) {
  const live = data.demo ?? data.live
  const api = useBehaviour(live?.scope)
  const site = live?.site
  const [practiceVersion, setPracticeVersion] = React.useState<QaVersion>()
  return (
    <div className="h-full min-h-0 p-3 md:p-4">
      <div className="h-full min-h-0 overflow-hidden rounded-xl border bg-card">
        <WorkspaceLayout
          id="behaviour"
          label="Rules and handing off"
          main="settings"
          columns={[
            { id: "settings", label: "Rules", defaultSize: 62, minSize: 420, collapsible: false, children: <Settings api={api} /> },
            {
              id: "practice", label: "Practice chat", defaultSize: 38, minSize: 300, maxSize: "55%",
              children: (
                <PanelSection title={<span className="inline-flex items-center gap-2">Practice chat <PracticeBadge version={practiceVersion} /></span>}
                  description="Try your changes. Visitors never see this." bodyClassName="p-0">
                  {site
                    ? <PracticeChat key={site.id} scope={{ workspaceId: live.scope.workspaceId, agentId: live.scope.agentId, widgetId: site.id }} version="draft" locale="en" onVersion={setPracticeVersion} draft={data.live?.overview.draftVersion ?? data.publish.version} />
                    : (
                      <div className="flex flex-col items-start gap-2 p-5">
                        <p className="m-0 text-[14px] font-medium">Add your website address to practise</p>
                        <p className="m-0 text-[13px] text-muted-foreground">The practice chat uses your website’s chat window. Nothing shows on your site until you publish and turn the chat on.</p>
                        <a href={websiteHash("website")} className="mt-1 inline-flex min-h-11 items-center rounded-[10px] bg-primary px-4 text-[14px] font-medium text-white hover:bg-primary-hover">Add website</a>
                      </div>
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

const STATUS_TEXT = { idle: "", saving: "Saving…", saved: "Saved to draft", error: "" } as const

function Settings({ api }: { api: BehaviourApi }) {
  // Rules and Handing off sit under Knowledge; the hash says which one is open.
  const tab: TabId = hashSection(useWebsiteHash()) === "handoff" ? "handoff" : "rules"
  const baseId = React.useId()
  const state = api.state
  const readOnly = !!state && !state.can_write

  return (
    <PanelSection bodyClassName="p-0">
      <div className="flex h-full min-h-0 flex-col">
        <KnowledgeSwitch current={tab}
          status={<span role="status" title="Changes go to the draft; visitors see them after you publish." className="hidden shrink-0 text-[12.5px] text-muted-foreground sm:inline">{api.progress || STATUS_TEXT[api.status]}</span>} />

        {(api.error || readOnly) && (
          <p role={api.error ? "alert" : "status"} className={cn("m-0 shrink-0 border-b px-4 py-2 text-[12.5px]", api.error ? "bg-danger-soft text-destructive" : "bg-muted text-muted-foreground")}>
            {api.error || "Your role can view how the assistant behaves but not change it."}
          </p>
        )}

        <div id={`${baseId}-${tab}-panel`}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 [scrollbar-width:thin] md:px-6">
          <div className="@container mx-auto max-w-[760px]">
            {!state ? (
              api.loadError ? (
                <div role="alert" className="flex flex-col items-start gap-2">
                  <p className="m-0 text-[13px] text-destructive">{api.loadError}</p>
                  <button type="button" onClick={() => void api.reload()} className="min-h-11 rounded-[10px] border px-4 text-[14px] font-medium hover:border-border-strong">Try again</button>
                </div>
              ) : <LoadingTab />
            ) : (
              <>
                {tab === "rules" && <RulesTab api={api} rules={state.rules} readOnly={readOnly} />}
                {tab === "handoff" && <HandoffTab api={api} behaviour={state.behaviour} readOnly={readOnly} />}
              </>
            )}
          </div>
        </div>
      </div>
    </PanelSection>
  )
}

function LoadingTab() {
  return (
    <div role="status" aria-label="Loading behaviour" className="flex flex-col gap-5">
      <Skeleton height={20} width="40%" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_2fr]"><Skeleton height={46} /><Skeleton height={68} /></div>
      <SkeletonText lines={1} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><SkeletonCard height={64} /><SkeletonCard height={64} /><SkeletonCard height={64} /></div>
      <SkeletonCard height={68} />
    </div>
  )
}
