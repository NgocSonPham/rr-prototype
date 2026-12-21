"use client"

// The Conversations filters (Status, Website, Assistant) as sections of the
// shared filter popover (components/ui/filter-popover.tsx).

import type { FilterSection } from "@/components/ui/filter-popover"
import { FILTERS } from "../website-agents/conversations/inbox-list"
import type { ConversationTab } from "../website-agents/conversations/logic"
import type { ConversationFilters } from "./route"

type Option = { value: string; label: string }

export function conversationFilterSections({ filters, onChange, counts, sites, assistants }: {
  filters: ConversationFilters
  onChange: (next: ConversationFilters) => void
  counts?: Partial<Record<ConversationTab, number>>
  sites: Option[]
  assistants: Option[]
}): FilterSection[] {
  const set = (patch: Partial<ConversationFilters>) => onChange({ ...filters, ...patch })
  return [
    {
      id: "tab", type: "single", label: "Status", value: filters.tab, defaultValue: "all",
      onChange: (tab) => set({ tab: tab as ConversationTab }),
      options: FILTERS.map((item) => ({ value: item.id, label: item.label, count: counts?.[item.id] ?? "–" })),
    },
    { id: "site", type: "select", label: "Website", allLabel: "All websites", value: filters.site, onChange: (site) => set({ site }), options: sites },
    { id: "assistant", type: "select", label: "Assistant", allLabel: "All assistants", value: filters.assistant, onChange: (assistant) => set({ assistant }), options: assistants },
  ]
}
