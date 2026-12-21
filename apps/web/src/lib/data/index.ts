// Typed data layer for apps/web. Every hook returns the same shape the views
// already use from lib/mock.ts and lib/campaign.ts, reading from Supabase when
// NEXT_PUBLIC_MOCK is off and falling back to the mock data otherwise.

export { getClient, IS_MOCK, DEMO_WORKSPACE_SLUG } from "./client"
export {
  mapAgent,
  mapTask,
  mapInboxItem,
  mapActivityEvent,
  mapChat,
} from "./mappers"
export { subscribeToTable, useLiveRows } from "./realtime"
export type { LiveEvent, LiveRows } from "./realtime"
export { useAgents } from "./use-agents"
export { useChats } from "./use-chats"
export { useInbox, useInboxAll } from "./use-inbox"
export { useTasks } from "./use-tasks"
export { useMessages } from "./use-messages"
export { useActivity, mockActivityEvents } from "./use-activity"
export { useCampaign, deriveCampaign, parsePlan } from "./use-campaign"
export type { CampaignData } from "./use-campaign"
export type { Agent, AgentId, Chat, ActivityEvent, Message, InboxItem } from "./types"
export { useCampaignOverview } from "./campaigns-overview"
