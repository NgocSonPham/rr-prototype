import * as React from "react"
import { getClient } from "@/lib/data/client"
import { readWebsiteConversation, type WebsiteInboxScope } from "@/lib/data/website-inbox"
import type { WidgetConversation } from "@/lib/data/widget"
import type { ConversationSource } from "@/lib/website-agent/lesson-source"

export function useConversationSource(scope: WebsiteInboxScope | undefined, source: ConversationSource | undefined): {
  thread?: WidgetConversation
  error?: string
  reload?: () => void
} {
  const workspaceId = scope?.workspaceId
  const selectedWidgetId = scope?.widgetId
  const { widgetId, conversationId } = source ?? {}
  const [retry, reload] = React.useReducer((count: number) => count + 1, 0)
  const key = JSON.stringify([workspaceId, widgetId, conversationId, retry])
  const [result, setResult] = React.useState<{ key: string; thread?: WidgetConversation; error?: string }>()

  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId || !widgetId || !conversationId || selectedWidgetId !== widgetId) return
    const request = new AbortController()
    void readWebsiteConversation(client, { workspaceId, widgetId }, conversationId, request.signal).then(
      (thread) => { if (!request.signal.aborted) setResult({ key, thread }) },
      () => {
        if (!request.signal.aborted) setResult({ key, error: "This conversation could not be loaded for the selected site." })
      },
    )
    return () => request.abort()
  }, [workspaceId, selectedWidgetId, widgetId, conversationId, key])

  if (source && selectedWidgetId !== widgetId) {
    return { error: "This conversation belongs to a different website selection." }
  }
  return { ...(result?.key === key ? result : undefined), reload }
}
