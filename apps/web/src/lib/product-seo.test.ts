import Overview from "../app/website-assistants/page"
import { metadata as appLayoutMetadata } from "../app/app/layout"
import { metadata as signInLayoutMetadata } from "../app/(auth)/sign-in/layout"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import robots from "../app/robots"
import sitemap from "../app/sitemap"
import manifest from "../app/manifest"
import { GET } from "../app/llms.txt/route"
import {
  brand,
  capabilities,
  faq,
  formatDocumentTitle,
  noIndex,
  privatePageMetadata,
  productMetadata,
  productSchema,
  productionOrigin,
  title,
  websiteAssistantsDescription,
  websiteAssistantsTitle,
} from "./product-seo"

const origin = "https://assistants.example.com"
const canonical = origin + "/website-assistants"

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("VERCEL", "1")
  vi.stubEnv("VERCEL_ENV", "production")
  vi.stubEnv("RR_SEO_ORIGIN", origin + "/")
})
afterEach(() => vi.unstubAllEnvs())

it("uses clear Page | Brand titles across root layout and /website-assistants overview", () => {
  expect(productMetadata(false)).toMatchObject({
    title: { default: title, template: `%s | ${brand}` },
    applicationName: brand,
    manifest: "/manifest.webmanifest",
    openGraph: { title, siteName: brand, locale: "en_US" },
    twitter: { title, card: "summary_large_image" },
    icons: {
      icon: expect.arrayContaining([
        expect.objectContaining({ url: "/favicon.ico" }),
        expect.objectContaining({ url: "/favicon.svg" }),
      ]),
    },
  })

  expect(productMetadata(true)).toMatchObject({
    title: { absolute: websiteAssistantsTitle },
    description: websiteAssistantsDescription,
    openGraph: { title: websiteAssistantsTitle, description: websiteAssistantsDescription, url: canonical },
    twitter: { title: websiteAssistantsTitle, description: websiteAssistantsDescription },
  })
})

it("formats runtime workspace document titles with page, scope, and brand", () => {
  expect(formatDocumentTitle(["Workflows", "The Ten Commandments for the AI Age"])).toBe(
    `Workflows · The Ten Commandments for the AI Age | ${brand}`,
  )
  expect(formatDocumentTitle([null, "WorkOptional.ai"])).toBe(`WorkOptional.ai | ${brand}`)
  expect(formatDocumentTitle([])).toBe(title)
})

it("keeps workspace and auth routes strictly noindex with explicit titles", () => {
  expect(appLayoutMetadata).toMatchObject({ title: "Workspace", robots: noIndex })
  expect(signInLayoutMetadata).toMatchObject({ title: "Sign in", robots: noIndex })
  expect(privatePageMetadata("Onboarding")).toEqual({ title: "Onboarding", robots: noIndex })
})

it("indexes public marketing pages, generates GEO llms.txt & Schema.org graph, and keeps app metadata private", async () => {
  expect(productMetadata().robots).toEqual(noIndex)
  expect(productMetadata().alternates).toBeUndefined()
  expect(productMetadata(true)).toMatchObject({
    alternates: { canonical },
    robots: expect.objectContaining({ index: true, follow: true }),
    openGraph: {
      url: canonical,
      images: [{ url: origin + "/og.png", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image" },
  })
  expect(sitemap()).toEqual([
    { url: origin + "/", changeFrequency: "weekly", priority: 1 },
    { url: canonical, changeFrequency: "weekly", priority: 0.9 },
    { url: origin + "/brand-kit", changeFrequency: "monthly", priority: 0.6 },
  ])
  expect(robots()).toMatchObject({
    rules: { disallow: "/", allow: expect.arrayContaining(["/$", "/brand-kit", "/website-assistants$", "/llms.txt"]) },
    sitemap: origin + "/sitemap.xml",
  })

  const text = await GET().text()
  expect(text).toContain(`# ${brand}`)
  expect(text.match(/https?:\/\/[^)]+/g)).toEqual([origin + "/", canonical, origin + "/brand-kit"])
  expect(text).not.toContain("/app")
  expect(text).not.toContain("/sign-in")
  for (const cap of capabilities) expect(text).toContain(cap)
  for (const [question, answer] of faq) {
    expect(text).toContain(question)
    expect(text).toContain(answer)
  }

  const graph = productSchema()["@graph"]
  expect(graph.map((entry) => entry["@type"])).toEqual([
    "Organization",
    "WebSite",
    "WebPage",
    "SoftwareApplication",
    "FAQPage",
  ])
  expect(graph.at(-1)).toEqual({
    "@type": "FAQPage",
    url: canonical,
    inLanguage: "en",
    mainEntity: faq.map(([name, answer]) => ({
      "@type": "Question",
      name,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  })
})

it.each([
  undefined,
  "",
  "http://example.com",
  "https://localhost",
  "https://127.0.0.1",
  "https://user@example.com",
  origin + "/sign-in",
  origin + "?q",
  origin + "#workspace",
  origin + ":8443",
  "https://xn--.com",
])("rejects invalid origin %s", (raw) => {
  vi.stubEnv("RR_SEO_ORIGIN", raw)
  vi.stubEnv("APP_URL", origin)
  expect(productionOrigin()).toBeNull()
})

it.each(["preview", "development", undefined])(
  "keeps non-production Vercel builds undiscoverable (%s)",
  async (stage) => {
    vi.stubEnv("VERCEL_ENV", stage)
    expect(productMetadata(true).robots).toEqual(noIndex)
    expect(productMetadata(true).alternates).toBeUndefined()
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } })
    expect(sitemap()).toEqual([])
    expect(await GET().text()).toBe("")
    expect(JSON.stringify(productSchema())).not.toContain(origin)
  },
)

it("ships the manifest and all public artwork locally", () => {
  expect(manifest()).toMatchObject({ name: title, short_name: brand, theme_color: "#D51027", start_url: "/app" })
  for (const file of [
    "favicon.ico",
    "favicon.svg",
    "favicon-32.png",
    "revenuesrocket.svg",
    "app-180.png",
    "app-512.png",
    "og.png",
  ]) {
    expect(readFileSync(new URL("../../public/" + file, import.meta.url)).length).toBeGreaterThan(100)
  }
})

it("renders public FAQs and structured data without an app session", () => {
  const html = renderToStaticMarkup(Overview())
  expect(html).toContain('href="/sign-in"')
  const schema = html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)?.[1]
  expect(JSON.parse(schema ?? "null")).toEqual(productSchema())
  const visible = html.replace(/<script.*?<\/script>/g, "")
  for (const [question, answer] of faq) {
    expect(visible).toContain(question)
    expect(visible).toContain(answer)
  }
})
