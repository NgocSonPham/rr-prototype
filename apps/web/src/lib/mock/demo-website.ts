import { emptySnapshot } from "../mcp/snapshot"
import type { Snapshot } from "../mcp/types"
import { demoVersion } from "./website-portal"

function createState() {
  const live = demoVersion("live")
  const draft = demoVersion("draft")
  const published = emptySnapshot("Help readers explore WorkOptional.ai.")
  return {
    live: live.number,
    next: draft.number,
    revision: 1,
    history: new Map<number, Snapshot>([[live.number, published]]),
    draft: { ...published, persona: "Help readers join the Book 2 launch list at workoptional.ai/book. Never give investment advice." } as Snapshot | null,
  }
}

const states = new Map<string, ReturnType<typeof createState>>()
export function demoWebsite(scope: { workspaceId: string; agentId: string }) {
  const key = JSON.stringify([scope.workspaceId, scope.agentId])
  if (!states.has(key)) states.set(key, createState())
  return states.get(key)!
}
