import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { PostPreview } from "./post-preview"

const page = {
  name: "WorkOptional.ai",
  avatarUrl: "/demo/book2/workoptional.png",
  headline: "Automate Work, Amplify Life",
  companyPage: true,
  text: "The Hard Call",
}

it.each(["linkedin", "facebook"] as const)("shows the company identity on %s", (platform) => {
  const html = renderToStaticMarkup(<PostPreview post={{ ...page, platform }} />)
  expect(html).toContain(page.name)
  expect(html).toContain(page.avatarUrl)
  expect(html).not.toContain("1st")
  if (platform === "linkedin") expect(html).toContain(page.headline)
})

it("retains connection labels for personal LinkedIn posts", () => {
  const html = renderToStaticMarkup(<PostPreview post={{ platform: "linkedin", name: "Alex", text: "Hello" }} />)
  expect(html).toContain("1st")
})
