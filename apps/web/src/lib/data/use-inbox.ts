"use client"

import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { mapInboxItem } from "./mappers"
import { useCampaign as useMockCampaign } from "../campaign"
import type { InboxItem } from "../campaign"
import { MOCK_CREATED_AT, MOCK_INBOX_FIXTURES } from "./mock-inbox"

/**
 * Everything the crew needs from the user (shape of `useCampaign().items`).
 * Live via realtime; resolves each item's task to its short id (T3).
 *
 * Only items still waiting on the user are returned: approving one writes
 * `status: 'done'`, so it leaves the list (and the open count) on the next
 * realtime update.
 */
export function useInbox(): InboxItem[] {
  return useInboxRows(false).filter((item) => (item.status ?? "open") === "open")
}

/**
 * Every Inbox item, open and done, newest first. The Inbox view filters them;
 * in mock mode the realistic fixtures (one of each group) are added.
 */
export function useInboxAll(): InboxItem[] {
  return useInboxRows(true)
}

function useInboxRows(withFixtures: boolean): InboxItem[] {
  const client = getClient()
  const { rows, loading } = useLiveRows("inbox_items")
  const mock = useMockCampaign()
  const [taskCodes, setTaskCodes] = React.useState<Map<string, string>>(new Map())
  const [campaigns, setCampaigns] = React.useState<Map<string, string>>(new Map())

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const [{ data: tasks }, { data: names }] = await Promise.all([
        client.from("tasks").select("id, code"),
        client.from("campaigns").select("id, name"),
      ])
      if (!active) return
      setTaskCodes(new Map((tasks ?? []).map((t) => [t.id, t.code])))
      // Campaign names are the Inbox's automatic tags.
      setCampaigns(new Map((names ?? []).map((c) => [c.id, c.name])))
    })()
    return () => {
      active = false
    }
  }, [client])

  const items = React.useMemo(
    () =>
      [...rows]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((row) =>
          mapInboxItem(row, row.task_id ? taskCodes.get(row.task_id) : undefined, row.campaign_id ? campaigns.get(row.campaign_id) : undefined),
        ),
    [rows, taskCodes, campaigns],
  )

  const mockItems = React.useMemo(
    () => [
      ...mock.items.map((i) => ({ ...i, campaignId: "mock-book-launch", createdAt: i.createdAt ?? MOCK_CREATED_AT })),
      ...(withFixtures ? MOCK_INBOX_FIXTURES : []),
    ],
    [mock.items, withFixtures],
  )
  if (IS_MOCK) return mockItems
  return loading ? [] : items
}
