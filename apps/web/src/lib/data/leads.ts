"use client"

// Leads data: `leads` rows captured by POST /api/leads and the embeddable
// sign-up form, in the shape the Leads table renders. Reads Supabase through
// the shared live-rows hook so a new sign-up appears without a reload; falls
// back to the mock LEADS only when the app runs on mock data (live: empty while loading).

import * as React from "react"
import { LEADS } from "../mock"
import { getClient, IS_MOCK } from "./client"
import { leadViews } from "./leads-core"
import type { LeadView } from "./leads-core"
import { useLiveRows } from "./realtime"

export type { LeadRow, LeadView, Utm } from "./leads-core"
export { LEAD_STAGES, leadStage, leadViews, mapLead, relativeWhen, stageCounts } from "./leads-core"
export type { LeadStage } from "./leads-core"

/** Live leads for the Leads table, newest first; the mock LEADS only in mock mode. */
export function useLeads(): LeadView[] {
  const client = getClient()
  const mock = React.useMemo(() => LEADS, [])
  const { rows, loading } = useLiveRows("leads")
  const live = React.useMemo(() => leadViews(rows), [rows])

  if (!client || IS_MOCK) return mock
  return loading ? [] : live
}
