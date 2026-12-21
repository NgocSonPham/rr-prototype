export const briefFields = {
  description: "What is this project about?",
  goal: "What do you want to achieve?",
  product: "Product or service",
  audience: "Target audience",
  metrics: "Success metrics",
  timeline: "Dates and milestones",
  channels: "Channels",
  deliverables: "Deliverables",
  voice: "Tone for this project",
  constraints: "Requirements and limits",
  references: "Reference links",
}

export type BriefKey = keyof typeof briefFields
export type Brief = Partial<Record<BriefKey, string>>

export function readBrief(raw: unknown): Brief {
  const brief: Brief = {}
  if (!raw || typeof raw !== "object") return brief
  for (const key of Object.keys(briefFields) as BriefKey[]) {
    const value = (raw as Brief)[key]
    if (typeof value === "string" && value.trim()) brief[key] = value.trim().slice(0, 1000)
  }
  return brief
}

export function workspaceBrief(meta: Record<string, unknown> | null) {
  return readBrief(meta?.project_brief ?? { description: meta?.description, goal: meta?.goal })
}
