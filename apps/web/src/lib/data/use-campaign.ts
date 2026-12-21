"use client"

import { useOpenCampaignId } from "./open-campaign"
import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { deriveCampaign } from "./derive"
import type { CampaignData } from "./derive"
import { useCampaign as useMockCampaign } from "../campaign"

export type { CampaignData }
export { deriveCampaign, parsePlan } from "./derive"

/**
 * The campaign bundle the views use today (running/day/signups/items/stuck/…).
 * Falls back to the mock computation unless live Supabase is configured.
 */
export function useCampaign(): CampaignData {
  const mock = useMockCampaign()
  const client = getClient()
  const openId = useOpenCampaignId()
  const [data, setData] = React.useState<CampaignData>(() => (IS_MOCK ? mock : deriveCampaign(null, [], [])))

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      // The campaign picked in the side nav, else the newest.
      const pick = client.from("campaigns").select("*")
      const { data: campaigns } = await (openId ? pick.eq("id", openId) : pick.order("created_at", { ascending: false }).limit(1))
      const campaign = campaigns?.[0] ?? null
      if (!active) return
      if (!campaign) {
        setData(deriveCampaign(null, [], []))
        return
      }
      const [{ data: taskRows }, { data: inboxRows }] = await Promise.all([
        client.from("tasks").select("*").eq("campaign_id", campaign.id),
        client.from("inbox_items").select("*").eq("campaign_id", campaign.id),
      ])
      if (!active) return
      setData(deriveCampaign(campaign, taskRows ?? [], inboxRows ?? []))
    })()
    return () => {
      active = false
    }
  }, [client, openId])

  return IS_MOCK ? mock : data
}
