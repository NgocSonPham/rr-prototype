import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  AgentStudioError,
  archiveAgent,
  cloneVersionConfig,
  deleteAgentDraft,
  filterStudioAgents,
  getActiveConfig,
  getLatestVersionNumber,
  loadStudioAgents,
  MAX_DESCRIPTION_LENGTH,
  MAX_INSTRUCTIONS_LENGTH,
  publishAgentVersion,
  resetStudioAgents,
  restoreAgent,
  saveAgentDraft,
  setAgentCurrentVersion,
} from "./agent-studio-seed"
import { computeConfigDiff, computeLineDiff, formatModelLabel } from "./agent-version-diff"

const ORG = "versioning-test-org"

beforeEach(() => {
  resetStudioAgents(ORG)
})

afterEach(() => {
  resetStudioAgents(ORG)
})

describe("Core Agent Studio Versioning Mutations", () => {
  it("saveAgentDraft appends v2 draft without changing currentVersion and rejects stale expectedLatestVersion", () => {
    const initialInky = loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!
    expect(initialInky.currentVersion).toBe(1)
    expect(getLatestVersionNumber(initialInky)).toBe(1)

    const nextConfig = cloneVersionConfig(getActiveConfig(initialInky)!)
    nextConfig.description = "Updated creator description for book launch."
    nextConfig.instructions = `${nextConfig.instructions}\n- Always include a clear reader takeaway.`

    const { agent: afterDraft, version: v2 } = saveAgentDraft(ORG, "inky", nextConfig, 1)
    expect(v2.version).toBe(2)
    expect(v2.stage).toBe("draft")
    expect(afterDraft.currentVersion).toBe(1)
    expect(afterDraft.versions).toHaveLength(2)

    // Persisted cleanly on reload
    const reloaded = loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!
    expect(reloaded.currentVersion).toBe(1)
    expect(reloaded.versions.map((v) => `${v.version}:${v.stage}`)).toEqual(["1:published", "2:draft"])

    // Stale expectedLatestVersion (1 instead of 2) throws conflict error
    expect(() => saveAgentDraft(ORG, "inky", nextConfig, 1)).toThrow(AgentStudioError)
    try {
      saveAgentDraft(ORG, "inky", nextConfig, 1)
    } catch (err) {
      expect((err as AgentStudioError).code).toBe("conflict")
    }
  })

  it("saveAgentDraft enforces Core validation limits (description, instructions, guardrails)", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)

    expect(() =>
      saveAgentDraft(ORG, "inky", { ...base, description: "x".repeat(MAX_DESCRIPTION_LENGTH + 1) }, 1),
    ).toThrow(/1,024/)

    expect(() =>
      saveAgentDraft(ORG, "inky", { ...base, instructions: "x".repeat(MAX_INSTRUCTIONS_LENGTH + 1) }, 1),
    ).toThrow(/16,000/)

    expect(() =>
      saveAgentDraft(ORG, "inky", { ...base, guardrails: { maxConcurrentRuns: 25, budgetPerDayUsd: 10 } }, 1),
    ).toThrow(/1 and 20/)

    expect(() =>
      saveAgentDraft(ORG, "inky", { ...base, guardrails: { maxConcurrentRuns: 5, budgetPerDayUsd: 1500 } }, 1),
    ).toThrow(/\$0 and \$1000/)
  })

  it("publishAgentVersion promotes saved draft to published and updates currentVersion", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)
    saveAgentDraft(ORG, "inky", { ...base, description: "Draft v2 copy" }, 1)

    // Stale expectedCurrentVersion fails cleanly
    expect(() => publishAgentVersion(ORG, "inky", 2, 99)).toThrow(AgentStudioError)

    const { agent: published, version } = publishAgentVersion(ORG, "inky", 2, 1)
    expect(version.version).toBe(2)
    expect(version.stage).toBe("published")
    expect(published.currentVersion).toBe(2)
    expect(published.versions.map((v) => `${v.version}:${v.stage}`)).toEqual(["1:published", "2:published"])
  })

  it("setAgentCurrentVersion rolls back to v1 while keeping v2 published in History", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)
    saveAgentDraft(ORG, "inky", { ...base, description: "Launch v2" }, 1)
    publishAgentVersion(ORG, "inky", 2, 1)

    // Draft v3 cannot be set as current directly
    saveAgentDraft(ORG, "inky", { ...base, description: "Unpublished v3" }, 2)
    expect(() => setAgentCurrentVersion(ORG, "inky", 3, 2)).toThrow(/Only published versions/)

    // Rollback to v1 leaves v2 published intact
    const rolledBack = setAgentCurrentVersion(ORG, "inky", 1, 2)
    expect(rolledBack.currentVersion).toBe(1)
    expect(rolledBack.versions.find((v) => v.version === 2)?.stage).toBe("published")
    expect(rolledBack.versions.find((v) => v.version === 3)?.stage).toBe("draft")
  })

  it("deleteAgentDraft deletes non-current draft and blocks deleting current, published, or sole version", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)

    // Cannot delete sole published v1
    expect(() => deleteAgentDraft(ORG, "inky", 1)).toThrow(AgentStudioError)

    saveAgentDraft(ORG, "inky", { ...base, description: "Disposable draft" }, 1)
    const afterDelete = deleteAgentDraft(ORG, "inky", 2)
    expect(afterDelete.versions).toHaveLength(1)
    expect(afterDelete.versions[0]?.version).toBe(1)

    // Publish v2, rollback to v1, verify published v2 still cannot be deleted
    saveAgentDraft(ORG, "inky", { ...base, description: "Published v2" }, 1)
    publishAgentVersion(ORG, "inky", 2, 1)
    setAgentCurrentVersion(ORG, "inky", 1, 2)
    expect(() => deleteAgentDraft(ORG, "inky", 2)).toThrow(/Published version/)
  })

  it("archiveAgent and restoreAgent move agent between Active and Archived while preserving history", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)
    saveAgentDraft(ORG, "inky", { ...base, description: "v2 before archive" }, 1)

    const archived = archiveAgent(ORG, "inky")
    expect(archived.archived).toBe(true)
    expect(archived.versions).toHaveLength(2)

    const allAfterArchive = loadStudioAgents(ORG)
    expect(filterStudioAgents(allAfterArchive, "", "active").some((a) => a.templateKey === "inky")).toBe(false)
    expect(filterStudioAgents(allAfterArchive, "", "archived").map((a) => a.templateKey)).toEqual(["inky"])

    const restored = restoreAgent(ORG, "inky")
    expect(restored.archived).toBe(false)
    expect(restored.versions).toHaveLength(2)
    expect(filterStudioAgents(loadStudioAgents(ORG), "", "active").some((a) => a.templateKey === "inky")).toBe(true)
  })
})

describe("Line-by-Line & Config Diff Helper", () => {
  it("computes added, removed, and unchanged lines accurately", () => {
    const before = ["Line 1", "Line 2 old", "Line 3"].join("\n")
    const after = ["Line 1", "Line 2 new", "Line 3", "Line 4 added"].join("\n")

    const lines = computeLineDiff(before, after)
    expect(lines).toEqual([
      { type: "same", text: "Line 1", oldLine: 1, newLine: 1 },
      { type: "remove", text: "Line 2 old", oldLine: 2 },
      { type: "add", text: "Line 2 new", newLine: 2 },
      { type: "same", text: "Line 3", oldLine: 3, newLine: 3 },
      { type: "add", text: "Line 4 added", newLine: 4 },
    ])
  })

  it("detects field-level changes across Description, Model, Guardrails, and Instructions", () => {
    const base = cloneVersionConfig(getActiveConfig(loadStudioAgents(ORG).find((a) => a.templateKey === "inky")!)!)
    expect(computeConfigDiff(base, base).hasChanges).toBe(false)

    const edited = cloneVersionConfig(base)
    edited.description = "Shorter description"
    edited.model = { kind: "model", id: "deepseek-v4.1-flash", version: 1 }
    edited.guardrails = { maxConcurrentRuns: 8, budgetPerDayUsd: 20 }
    edited.instructions = `${base.instructions}\n- Close with one concrete CTA.`

    const diff = computeConfigDiff(base, edited)
    expect(diff.hasChanges).toBe(true)
    expect(diff.descriptionChanged).toBe(true)
    expect(diff.modelChanged).toBe(true)
    expect(diff.baseModelLabel).toBe(formatModelLabel(null))
    expect(diff.targetModelLabel).toContain("Registry")
    expect(diff.guardrailsChanged).toBe(true)
    expect(diff.instructionsChanged).toBe(true)
    expect(diff.addedLines).toBe(1)
    expect(diff.removedLines).toBe(0)
  })
})
