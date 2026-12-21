import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { CONNECTOR_DIRECTORY } from "../../lib/connectors"
import { CompanyConnectorsView } from "./company-connectors-view"
import { ConnectorBrandIcon, hasOfficialBrandLogo } from "./connector-brand-icon"
import { MyConnectorsTab } from "./my-connectors-tab"

const ORG = {
  id: "org-1",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [{ id: "p-1", slug: "book-launch", name: "Book Launch", role: "owner", active: true }],
}

describe("ConnectorBrandIcon & Official Brand SVGs", () => {
  it("provides official brand vector SVGs for every directory connector and BYOK AI vendor", () => {
    const providers = [
      ...CONNECTOR_DIRECTORY.map((c) => c.providerId),
      "google_drive",
      "openai",
      "anthropic",
      "google",
      "deepseek",
      "openrouter",
    ]

    for (const provider of providers) {
      expect(hasOfficialBrandLogo(provider)).toBe(true)
      const html = renderToStaticMarkup(<ConnectorBrandIcon provider={provider} size={36} />)
      expect(html).toContain("<svg")
      expect(html).toContain(`data-testid="brand-icon-`)
    }
  })

  it("falls back gracefully to a crisp monochrome Plug icon for unknown providers", () => {
    expect(hasOfficialBrandLogo("custom_internal_erp")).toBe(false)
    const html = renderToStaticMarkup(<ConnectorBrandIcon provider="custom_internal_erp" size={36} />)
    expect(html).toContain("<svg")
    expect(html).toContain('data-testid="brand-icon-fallback"')
  })

  it("renders official brand SVG logos (not plain SL/GM/FB text boxes) in CompanyConnectorsView and MyConnectorsTab", () => {
    const companyHtml = renderToStaticMarkup(<CompanyConnectorsView org={ORG} initialTab="company" />)
    expect(companyHtml).toContain('data-testid="brand-icon-slack"')
    expect(companyHtml).toContain('data-testid="brand-icon-facebook_page"')
    expect(companyHtml).toContain('data-testid="brand-icon-gmail"')
    expect(companyHtml).not.toContain(">SL<")
    expect(companyHtml).not.toContain(">FB<")
    expect(companyHtml).not.toContain(">GM<")

    const byokHtml = renderToStaticMarkup(<CompanyConnectorsView org={ORG} initialTab="byok" />)
    expect(byokHtml).toContain('data-testid="brand-icon-deepseek"')

    const personalHtml = renderToStaticMarkup(<MyConnectorsTab orgSlug={ORG.slug} />)
    expect(personalHtml).toContain('data-testid="brand-icon-gmail"')
    expect(personalHtml).not.toContain(">GM<")
  })
})
