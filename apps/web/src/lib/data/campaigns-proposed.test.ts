import { readFileSync } from "node:fs"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getClient } from "./client"
import { createCampaignFromPlan, parseProposedPlan } from "./campaigns"

vi.mock("./client")
beforeEach(() => vi.mocked(getClient).mockReset().mockReturnValue(null))

// The plan Chief generates for the acceptance goal (#115), as the worker stores it.
const fixture = JSON.parse(
  readFileSync(new URL("../../../../../tasks/evidence/115/plan-fixture.json", import.meta.url), "utf8"),
) as { title: string; steps: { id: string; owner: string }[] }

describe("parseProposedPlan", () => {
  it("reads the generated plan from the plan message body", () => {
    const plan = parseProposedPlan(JSON.stringify(fixture))
    expect(plan?.title).toBe(fixture.title)
    expect(plan?.steps.map((s) => s.owner)).toEqual(["ollie", "scout", "inky", "ollie", "bea", "zip", "coco"])
  })

  it("returns null for the plain text body, so the card shows the book launch", () => {
    expect(parseProposedPlan("Campaign proposal · needs your OK")).toBeNull()
    expect(parseProposedPlan("")).toBeNull()
    expect(parseProposedPlan("{not json")).toBeNull()
    expect(parseProposedPlan(JSON.stringify({ title: "x", steps: [{ id: "T1" }] }))).toBeNull()
  })
})

describe("Create campaign with a generated plan", () => {
  it("passes the plan to create_campaign_from_plan unchanged", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { status: "created", campaign_id: "c1", campaign_name: fixture.title, tasks: 7, queued: 3 },
      error: null,
    })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)
    const plan = parseProposedPlan(JSON.stringify(fixture))!

    const result = await createCampaignFromPlan("chat-1", plan)

    expect(result.data).toMatchObject({ campaignId: "c1", taskCount: 7, created: true })
    expect(rpc).toHaveBeenCalledWith("create_campaign_from_plan", { p_chat_id: "chat-1", p_plan: fixture })
  })
})
