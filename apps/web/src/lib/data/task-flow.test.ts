import { describe, expect, it } from "vitest"
import type { CrewTask } from "../mock"
import { layoutFlow } from "./task-flow"

const t = (id: string, agent: string, title: string, deps: string[] = []): CrewTask => ({ id, agent: agent as CrewTask["agent"], title, start: 0, end: 0, deps })

describe("layoutFlow", () => {
  const tasks = [
    t("T1", "ollie", "Brand analysis"),
    t("T2", "scout", "Find groups"),
    t("T3", "inky", "Review the page", ["T1"]),
    t("T4", "inky", "Week-1 posts", ["T1", "T2"]),
    t("T5", "ollie", "Quality review", ["T3", "T4"]),
    t("T7", "zip", "Publish approved posts", ["T5"]),
    t("T8", "coco", "Reply to comments"),
  ]
  const flow = layoutFlow(tasks)
  const node = (id: string) => flow.nodes.find((n) => n.id === id)!

  it("puts steps that can run together side by side, each under what it waits for", () => {
    expect(node("T1").y).toBe(node("T2").y)
    expect(node("T3").y).toBe(node("T4").y)
    expect(node("T3").y).toBeGreaterThan(node("T1").y)
    expect(node("T5").y).toBeGreaterThan(node("T4").y)
  })
  it("hangs first steps under the start trigger and joins every dependency", () => {
    expect(flow.edges).toContainEqual({ from: "start", to: "T1" })
    expect(flow.edges).toContainEqual({ from: "start", to: "T2" })
    expect(flow.edges).toContainEqual({ from: "T2", to: "T4" })
    expect(flow.edges).toContainEqual({ from: "T4", to: "T5" })
  })
  it("gives event jobs their own trigger to the right, dashed to steps they wait for", () => {
    expect(node("trigger:T8")).toMatchObject({ type: "trigger", detail: "Each new comment" })
    expect(node("T8").x).toBeGreaterThan(node("T5").x)
    expect(flow.edges).toContainEqual({ from: "T5", to: "T7", dashed: true })
  })
})
