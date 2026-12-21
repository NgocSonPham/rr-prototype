import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { planAppRoute } from "@/lib/entry-page"
import { directory } from "@/lib/data/entry"
import OnboardingPage from "./page"

const params = vi.hoisted(() => new URLSearchParams())
vi.mock("next/navigation", () => ({ useSearchParams: () => params }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: true, getClient: () => { throw Error("Unexpected live client") } }))
vi.mock("@/lib/release", () => ({ IS_RELEASE: false }))
vi.mock("@/components/shell/dashboard-frame", () => ({ AccountDropdown: () => null }))
vi.mock("@/components/onboarding/onboarding-flow", () => ({ OnboardingFlow: () => <div>Legacy wizard</div> }))
vi.mock("@/components/onboarding/release-onboarding", () => ({ ReleaseOnboarding: () => null }))

it("starts rehearsal with an editable company even after a prior studio step", () => {
  for (const step of ["", "kit", "profile"]) {
    params.set("step", step)
    const html = renderToStaticMarkup(<OnboardingPage />)
    expect(html).toContain("Continue to Brand Kit")
    expect(html).toContain('value="WorkOptional.ai"')
    expect(html).not.toContain("Legacy wizard")
  }
  params.set("legacy", "1")
  expect(renderToStaticMarkup(<OnboardingPage />)).toContain("Legacy wizard")
  params.delete("legacy")
})

it("keeps direct workspace, company creation and project intake separate", async () => {
  const orgs = await directory("demo")
  const route = (search: string) => planAppRoute({ orgs, search, hash: "", mock: true, release: false })
  expect(route("")).toMatchObject({ kind: "replace", href: "/workoptional-ai" })
  expect(route("?create=1")).toEqual({ kind: "redirect", href: "/onboarding" })
  expect(route("?new=1")).toEqual({ kind: "redirect", href: "/workoptional-ai?new=1" })
})
