import { LoadingHost } from '../../components/loading-overlay';
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { IS_RELEASE } from "../../lib/release"
import SignIn from "./sign-in/page"
import SignUp from "./sign-up/page"
import CheckEmail from "./check-email/page"

vi.mock("next/navigation", async importOriginal => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({}),
}))
vi.mock("@/lib/release", () => import("../../lib/release"))
vi.mock("@/lib/auth-rules", () => import("../../lib/auth-rules"))
vi.mock("@/lib/entry-path", () => import("../../lib/entry-path"))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/components/auth/auth-ui", () => import("../../components/auth/auth-ui"))
const session = vi.hoisted(() => ({ loading: false, signedIn: false }))
vi.mock("@/lib/auth", () => ({ useSession: () => session }))
vi.mock("@/lib/data/client", () => ({ DEMO_EMAIL: null, IS_MOCK:false }))

it("keeps email, password and recovery while gating social login and registration", () => {
  const html = renderToStaticMarkup(<SignIn />)
  expect(html).toContain('type="email"')
  expect(html).toContain('type="password"')
  expect(html).toContain('href="/forgot-password"')
  for (const text of ["Continue with Google", "or sign in with email", "Create an account", "/sign-up"]) {
    expect(html.includes(text)).toBe(!IS_RELEASE)
  }
  if (IS_RELEASE) expect(html).not.toMatch(/Facebook|New to/)
  const check = renderToStaticMarkup(<CheckEmail />)
  expect(check.includes("/sign-up")).toBe(!IS_RELEASE)
  expect(check).toContain("/sign-in")
})

it("redirects before rendering the signup form in release only", () => {
  if (IS_RELEASE) {
    expect(() => renderToStaticMarkup(<SignUp />)).toThrow(expect.objectContaining({ digest: expect.stringContaining(";/sign-in;") }))
  } else {
    expect(renderToStaticMarkup(<SignUp />)).toContain("Create your account")
  }
})

it("shows the workspace loader instead of the form while session resolves", () => {
  try {
    const pages = IS_RELEASE ? [SignIn] : [SignIn, SignUp]
    for (const state of [{ loading: true, signedIn: false }, { loading: false, signedIn: true }]) {
      Object.assign(session, state)
      for (const Page of pages) {
        const html = renderToStaticMarkup(<><LoadingHost /><Page /></>);
        expect(html).toContain('role="status"')
        expect(html).toContain("Opening your workspace")
        expect(html).toContain('data:image/svg+xml;base64,');
        expect(html).not.toContain('type="password"')
      }
    }
  } finally {
    Object.assign(session, { loading: false, signedIn: false })
  }
})
