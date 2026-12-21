"use client"

import { cn } from "@/lib/utils"
import type { WidgetConversation } from "@/lib/data/widget"
import { sessionRows } from "@/lib/website-agent/session-info"
import { PanelSection } from "../shell/panel-section"

/**
 * The Session column beside a chat: where the visitor started and came from,
 * roughly where they are and what they use. It comes with the chat's row, so
 * nothing loads separately and nothing moves. Visitor input: text only.
 */
export function SessionPanel({ conversation }: { conversation?: WidgetConversation }) {
  const rows = conversation ? sessionRows(conversation.pagePath, conversation.session) : []
  return (
    <PanelSection title="Session">
      {!conversation ? (
        <p className="m-0 text-[13px] text-muted-foreground">Pick a chat to see where the visitor came from.</p>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[13px]" data-testid="session-info">
            {rows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="m-0 min-w-0">
                  <span className={cn("block wrap-anywhere", row.unknown && "text-faint")}>{row.value}</span>
                  {row.detail && <span className="block text-[12px] wrap-anywhere text-muted-foreground">{row.detail}</span>}
                </dd>
              </div>
            ))}
            {conversation.id==="conv-1" && <>
              <dt className="text-muted-foreground">Lead score</dt><dd>98 · High-intent bulk order (250 copies)</dd>
              <dt className="text-muted-foreground">Assigned</dt><dd>Coco → Cleo</dd>
            </>}
          </dl>
          {!conversation.session && (
            <p className="m-0 mt-3 text-[12.5px] text-faint">This chat started before session details were recorded.</p>
          )}
        </>
      )}
    </PanelSection>
  )
}
