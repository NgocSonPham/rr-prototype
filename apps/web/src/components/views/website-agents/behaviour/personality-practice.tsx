"use client"

import * as React from "react"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import type { QaTarget } from "@/lib/website-agent/qa/types"
import { PracticeChat } from "../practice-chat"
import { PanelSection } from "../shell/panel-section"
import type { PersonalityEditor } from "./use-personality"

export function PersonalityPractice({ data, editor }: { data: WebsiteAgentData; editor: PersonalityEditor }) {
  const [target, setTarget] = React.useState<QaTarget>("draft")
  const { site, scope } = (data.demo ?? data.live)!
  const { state, dirty, invalid, error } = editor
  const live = data.agent.live.version
  const unavailable = !site ? "Connect a website in Look to try your assistant."
    : !state ? editor.loadError || "Loading…"
    : !live && !state.has_draft ? "Edit the personality to start a draft."
    : ""
  const pause = error ? "Retry the draft save to send."
    : invalid ? "Finish the example to send."
    : editor.saving ? "Saving draft…"
    : !state?.has_draft ? "Edit to start a draft."
    : ""
  const status = target === "draft" && pause ? pause : "Private to you"
  return (
    <PanelSection title="Practice chat" description={<span role="status" title={status}>{status}</span>} bodyClassName="p-0 overflow-hidden" actions={
      <div role="group" aria-label="Practice version" className="flex rounded-lg bg-muted p-1">
        {(["draft", "live"] as const).map(id => <button key={id} type="button" disabled={id === "live" && !live}
          onClick={() => setTarget(id)} aria-pressed={id === target}
          className="min-h-9 rounded-md px-3 text-[13px] font-medium aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm disabled:opacity-50">
          {id === "draft" ? "Draft" : "Live"}
        </button>)}
      </div>
    }>
      {unavailable || !site || !state ? <p role="status" className="p-5 text-[13px] text-muted-foreground">{unavailable}</p> :
        <PracticeChat scope={{ workspaceId: scope.workspaceId, agentId: scope.agentId, widgetId: site.id }} version={target}
          session="personality" personalityDraft={target === "draft"
            ? { revision: dirty || pause ? null : state.revision, attach: editor.attachDraftTransport }
            : undefined} />}
    </PanelSection>
  )
}
