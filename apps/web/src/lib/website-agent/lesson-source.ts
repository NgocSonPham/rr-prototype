import { isUuid } from "../widget-core"

export const LESSON_TITLE_LIMIT = 120
export const LESSON_BODY_LIMIT = 1200

export type ConversationSource = { widgetId: string; conversationId: string }
type SourceRoute = "conversations" | "lessons"

export function lessonSourceHash(route: SourceRoute, source: ConversationSource) {
  return `#website-agents:${route}:${source.widgetId}:${source.conversationId}`
}

export function parseLessonSource(hash: string, route: SourceRoute): ConversationSource | undefined {
  const [section, page, widgetId, conversationId, extra] = hash.split(":")
  if (section === "#website-agents" && page === route && extra === undefined && isUuid(widgetId) && isUuid(conversationId)) {
    return { widgetId: widgetId.toLowerCase(), conversationId: conversationId.toLowerCase() }
  }
}
