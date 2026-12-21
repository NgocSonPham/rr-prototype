import { existsSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ReadyTeam } from "../../components/onboarding/ready-team"
import { signOut } from "../auth"
import { StepChief } from "../../components/onboarding/step-chief"
import { StepProfile } from "../../components/onboarding/step-profile"
import { StepConnect } from "../../components/onboarding/step-connect"
import { openBrand, saveCompanyBrand, ensureCompanyAssistant } from "../../components/onboarding/company-brand"
import { behaviourRequest } from "../../components/views/website-agents/behaviour/api"
import { versionsRequest, type Comparison, type VersionList } from "../../components/views/website-agents/publish/api"
import { demoTrendPack } from "../../components/workflows/trend-content-pack-view"
import { validateProjectForm } from "../onboarding/state"
import { guides } from "../pin-widget/screen-actions"
import { brandSteps, runDemo, trendSteps } from "./demo-runner"
import { TREND_THREAD } from "../content-os/editorial"
import { demoProject } from "./demo-onboarding"
import { buildSmartDemoReply, demoAssistantRequest } from "./demo-assistant"

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: true, getClient: () => null }))
vi.mock("@/lib/data/projects", () => ({ useProjects: () => ({ projects: [], loading: false }) }))

beforeEach(() => { vi.stubGlobal("fetch", vi.fn()) })
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

it("prepares the Book 2 profile, connections and Ikigai crew offline", async () => {
  expect(validateProjectForm(demoProject)).toEqual({})
  const mock = { form: demoProject, createdAt: Date.now() }
  const stages: string[] = []
  await runDemo(brandSteps, text => stages.push(text))
  expect(stages).toEqual(brandSteps)
  const next = async () => null
  const html = renderToStaticMarkup(<>
    <StepProfile mock={mock} onContinue={next} />
    <StepConnect mock={mock} onBack={next} onContinue={next} onLater={next} />
    <StepChief mock={mock} onBack={next} />
  </>)
  for (const label of ["logo-wave.png", "#E11D48", "LinkedIn", "Facebook", "Website Assistant", "Meet Ikigai"]) expect(html).toContain(label)
  expect(html).not.toMatch(/\b(?:Milo|Pin)\b/)
  const { profile } = await demoAssistantRequest<{ profile: { name: string } }>({ org: "demo", project: null }, { op: "list" })
  expect(profile.name).toBe("Ikigai")
})

it("retains edited Kit fields and local imagery without uploads", async () => {
  const cache = new Map()
  vi.stubGlobal("localStorage", { getItem: cache.get.bind(cache), setItem: cache.set.bind(cache) })
  const brand = (await openBrand("demo", "wo", true))!
  const project = { ...brand.saved!, font: "Manrope" }
  await saveCompanyBrand("demo", "wo", brand.revision, project)
  await ensureCompanyAssistant("wo")
  expect((await openBrand("demo", "wo", true))?.saved).toEqual(project)
})

it("publishes Coco’s edited draft and clears the comparison", async () => {
  const scope = { workspaceId: "demo", agentId: "consultant" }
  const result = await behaviourRequest(scope, { action: "settings", settings: { tone: "warm" } })
  expect(result).toMatchObject({ ok: true, data: { behaviour: { tone: "warm" } } })
  const diff = await versionsRequest<Comparison>(scope, "diff")
  await versionsRequest(scope, "publish", { ...diff.confirmation })
  expect((await versionsRequest<VersionList>(scope, "list")).agent.live_version_id).toBe(diff.confirmation?.version_id)
  expect((await versionsRequest<Comparison>(scope, "diff")).draft).toBeNull()
})

it("generates a staged pack with local media for every post", async () => {
  const steps: string[] = []
  const pack = await demoTrendPack("Book 2", text => steps.push(text))
  expect(steps).toEqual(trendSteps)
  expect(pack.posts).toHaveLength(20)
  for (const post of pack.posts) expect(existsSync("public" + post.generatedImageUrl)).toBe(true)
})

it("answers every contextual quick action", () => {
  for (const [screen, guide] of Object.entries(guides)) {
    expect(Object.keys(guide.actions).length).toBeGreaterThanOrEqual(2)
    for (const [question, answer] of Object.entries(guide.actions)) {
      expect(buildSmartDemoReply(`${question}\n\n[Active screen context]\nSection: ${screen}`)).toContain(answer)
    }
  }
})

it("shares the WorkOptional wave, brand drafts and seven specialists before chat", async () => {
  const kit = await openBrand("demo","demo",true)
  expect(kit?.saved?.gallery?.logos[0].id).toBe("/demo/workoptional/logo-wave.png")
  expect(kit?.saved?.studio?.socialDrafts?.li).toContain("Dr. Felix Arndt")
  const html = renderToStaticMarkup(<ReadyTeam onBack={()=>{}} progress="" onStart={()=>{}}/>)
  for (const label of ["Your team is ready", "Ready to meet", "Ikigai", "Ollie", "Scout", "Inky", "Bea", "Zip", "Coco", "Cleo"]) expect(html).toContain(label)
})

it("signs out to a fresh demo without calling auth", async () => {
  const replace = vi.fn()
  const removeItem = vi.fn()
  vi.stubGlobal("localStorage",{removeItem})
  vi.stubGlobal("sessionStorage",{removeItem})
  vi.stubGlobal("window",{location:{replace}})
  await signOut()
  expect(replace).toHaveBeenCalledWith("/onboarding")
  expect(removeItem).toHaveBeenCalledWith("rr:demo:brand:demo")
})

it("develops the launch brief through research before asking for approval",async()=>{
  const turns = await demoAssistantRequest<{id:string; prompt:string; answer:string}[]>(
    {org:"demo",project:null}, {op:"open",thread:TREND_THREAD},
  )
  expect(turns.map(t=>t.id)).toEqual(["turn-trend-brief","turn-trend-research","turn-trend-engine"])
  expect(turns[0].answer).toContain("Brand Kit")
  expect(turns[1].answer).toMatch(/Scout.*[\s\S]*3.4×[\s\S]*5\+ hours[\s\S]*2.2×[\s\S]*Ollie/)
  expect(turns[2].answer).toContain("Day 3")
  expect(turns[2].answer).toContain("Files")
})
