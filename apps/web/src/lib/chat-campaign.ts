// Explicit draft requests only. Advice and ordinary chat never create campaign records.
export function wantsCampaign(text: string) {
  return /^(?:(?:hãy|giúp tôi|please)\s+)?(?:tạo (?:bản nháp |nháp )?(?:chiến dịch|campaign)|(?:create|draft|build) (?:a |the )?(?:draft )?campaign)(?:\s|[.,!]|$)/i.test(text.trim())
}

export function campaignTeam(agents: { id: string; name: string }[]) {
  return ["inky", "ollie"].flatMap(id => {
    const match = agents.find(a => a.id === id || a.name.trim().toLowerCase() === id)
    return match ? [match.id] : []
  })
}

export const campaignInstructions = `Prepare a social campaign proposal for review, never claim it was saved, launched or posted. Respect the latest choices, voice and approved facts. If essential facts are missing or channels other than LinkedIn/Facebook are required, ask for clarification instead. Otherwise respond ONLY with this Markdown outline, preserving exact headings and order. Use the user's language for values and requested language for each finished post. Omit a post section if that network wasn't requested. No code fences. Use a placeholder for unknown links. Include a checkpoint and corrective action, clear owners and human approval before publication. Use a positive integer for Days and Target, with the unit separately.
# Campaign: short name
## Goal
a single measurable objective in under 100 characters without formatting
## Days
integer
## Target
integer
## Unit
metric name
## Audience
specific audience
## Strategy
angle, reasoning, sequencing and checkpoint
## CTA
action
## LinkedIn
publication-ready copy
## Facebook
publication-ready copy`

export function parseCampaign(answer: string) {
  const [title, ...sections] = answer.trim().split(/^##\s+(?=\w)/m)
  const name = /^# Campaign: *([^\n]{1,120})$/i.exec(title.trim())?.[1]?.trim()
  if (!name) return
  const fields = new Map<string,string>()
  for (const section of sections) {
    const [key, ...lines] = section.split("\n")
    fields.set(key.trim().toLowerCase(), lines.join("\n").trim())
  }
  const goal = fields.get("goal")?.replace(/\*/g, ""), unit = fields.get("unit"), audience = fields.get("audience")
  const strategy = fields.get("strategy"), cta = fields.get("cta")
  const days = Number(fields.get("days")), target = Number(fields.get("target"))
  const posts = (["linkedin","facebook"] as const).flatMap(channel => {
    const body = fields.get(channel)
    return body ? [{channel, body}] : []
  })
  if (!goal || !unit || !audience || !strategy || !cta || !posts.length ||
    !Number.isSafeInteger(days) || days < 3 || days > 365 || !Number.isSafeInteger(target) || target < 1) return
  return { name, goal, unit, audience, strategy, cta, days, target, posts }
}
export type ChatCampaign = NonNullable<ReturnType<typeof parseCampaign>>
