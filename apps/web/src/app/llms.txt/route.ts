import {
  brand,
  capabilities,
  description,
  faq,
  productionOrigin,
  publicPages,
  tagline,
} from "../../lib/product-seo"

export const dynamic = "force-static"

export function GET() {
  const origin = productionOrigin()
  const content = origin
    ? [
        `# ${brand}`,
        `> ${tagline}. ${description}`,
        "## Public Pages",
        publicPages
          .map((page) => `- [${page.title}](${origin}${page.path}): ${page.description}`)
          .join("\n"),
        "## Capabilities",
        capabilities.map((item) => `- ${item}`).join("\n"),
        "## Frequently Asked Questions",
        ...faq.map(([question, answer]) => `### ${question}\n\n${answer}`),
      ].join("\n\n") + "\n"
    : ""
  return new Response(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex",
    },
  })
}
