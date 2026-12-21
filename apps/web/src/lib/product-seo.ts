import type { Metadata } from "next"

export const brand = "RevenuesRocket.ai"
export const tagline = "AI Marketing & Sales Agent OS"
export const product = "Website Assistants"
export const title = `${brand} | ${tagline}`
export const websiteAssistantsTitle = `${product} | ${brand}`
export const description =
  "Run your AI marketing and sales crew from one workspace—plan campaigns, publish across channels, approve every output with human GO gates, and answer website visitors from approved knowledge."
export const websiteAssistantsDescription =
  "Answer website visitors’ questions from approved business information, test replies before publishing, and invite visitors to request follow-up."
export const theme = "#D51027"
export const path = "/website-assistants"

export const publicPages = [
  {
    path: "/",
    title: `${brand} | ${tagline}`,
    description:
      "Explore how RevenuesRocket.ai powers brand-aligned AI marketing campaigns, omnichannel publishing, and Website Assistants with human approval gates.",
    priority: 1,
    changeFrequency: "weekly" as const,
  },
  {
    path,
    title: websiteAssistantsTitle,
    description: websiteAssistantsDescription,
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
  {
    path: "/brand-kit",
    title: `Brand Kit & Logo Downloads | ${brand}`,
    description:
      "Download official RevenuesRocket.ai logos, app icons, colors, and brand usage guidance.",
    priority: 0.6,
    changeFrequency: "monthly" as const,
  },
] as const

export const capabilities = [
  "Website Assistants grounded strictly in approved business knowledge and FAQs, with pre-publish reply testing and opt-in lead capture.",
  "Brand-aligned AI marketing and sales agent crews covering research, copywriting, visual production, scheduling, replies, and lead follow-up.",
  "Human-in-the-loop GO approval gates before any post, message, or workflow action is published externally.",
  "Workspace-isolated company and project knowledge bases so private drafts and customer data stay scoped to the right team.",
] as const

export const faq = [
  [
    "Where do answers come from?",
    "Add your business information and FAQs in Knowledge. Publish the information you want your assistant to use when it answers visitors.",
  ],
  [
    "Can I try the assistant before visitors see it?",
    "Yes. Use Test to try real customer questions and review the replies and their sources before you publish.",
  ],
  [
    "How do I add it to my website?",
    "Add your website address, install the widget script on your site and publish your assistant. Visitors can open the chat without signing in.",
  ],
  [
    "Do visitors have to share an email address?",
    "No. Visitors can keep chatting without giving an email address. If they want follow-up, they can choose to share one.",
  ],
  [
    "How does human approval work before content is published?",
    "Every external publish action goes through an explicit GO approval gate so your team reviews copy, visuals, and destination links before anything goes live.",
  ],
] as const

// The app's OAuth issuer and request Host are not a public indexing opt-in.
export function productionOrigin() {
  const raw = process.env.RR_SEO_ORIGIN?.trim()
  const stage = process.env.VERCEL_ENV
  if (
    !raw ||
    process.env.NODE_ENV !== "production" ||
    ((process.env.VERCEL || stage) && stage !== "production")
  )
    return null
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\/?$/i.test(raw)) return null
  if (!URL.canParse(raw)) return null
  const url = new URL(raw)
  return /\.(?:localhost|local|internal|invalid|test)$/.test(url.hostname) ? null : url.origin
}

export const noIndex = { index: false, follow: false } as const

export function formatDocumentTitle(parts: Array<string | null | undefined>): string {
  const clean = parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
  if (clean.length === 0) return title
  return `${clean.join(" · ")} | ${brand}`
}

export function privatePageMetadata(pageTitle: string, pageDescription?: string): Metadata {
  return {
    title: pageTitle,
    ...(pageDescription ? { description: pageDescription } : {}),
    robots: noIndex,
  }
}

export function productMetadata(isOverview = false): Metadata {
  const origin = productionOrigin()
  const canonical = origin && isOverview ? origin + path : undefined
  const pageTitle = isOverview ? websiteAssistantsTitle : title
  const pageDescription = isOverview ? websiteAssistantsDescription : description
  const images = origin
    ? [
        {
          url: origin + "/og.png",
          width: 1200,
          height: 630,
          alt: "RevenuesRocket.ai — One marketing team. Many local voices.",
        },
      ]
    : [
        {
          url: "/og.png",
          width: 1200,
          height: 630,
          alt: "RevenuesRocket.ai — One marketing team. Many local voices.",
        },
      ]

  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: isOverview
      ? { absolute: websiteAssistantsTitle }
      : { default: title, template: `%s | ${brand}` },
    description: pageDescription,
    applicationName: brand,
    manifest: "/manifest.webmanifest",
    robots: canonical
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-snippet": -1,
            "max-image-preview": "large",
          },
        }
      : noIndex,
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: brand,
      title: pageTitle,
      description: pageDescription,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description: pageDescription,
      images,
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: { url: "/app-180.png", sizes: "180x180", type: "image/png" },
    },
  }
}

export function productSchema() {
  const origin = productionOrigin()
  const pageUrl = origin ? origin + path : undefined
  const siteUrl = origin ? origin + "/" : undefined
  const orgId = origin ? origin + "/#organization" : "#organization"
  const siteId = origin ? origin + "/#website" : "#website"
  const appId = origin ? origin + "/#software" : "#software"

  const organization = {
    "@type": "Organization",
    "@id": orgId,
    name: brand,
    url: siteUrl,
    description,
    logo: origin
      ? {
          "@type": "ImageObject",
          url: origin + "/app-512.png",
          width: 512,
          height: 512,
        }
      : undefined,
  }

  const website = {
    "@type": "WebSite",
    "@id": siteId,
    name: brand,
    url: siteUrl,
    inLanguage: "en",
    publisher: { "@id": orgId },
  }

  const software = {
    "@type": "SoftwareApplication",
    "@id": appId,
    name: websiteAssistantsTitle,
    description: websiteAssistantsDescription,
    url: pageUrl,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    featureList: [...capabilities],
    publisher: { "@id": orgId },
  }

  const webPage = {
    "@type": "WebPage",
    url: pageUrl,
    name: websiteAssistantsTitle,
    inLanguage: "en",
    description: websiteAssistantsDescription,
    isPartOf: { "@id": siteId },
    mainEntity: { "@id": appId },
    primaryImageOfPage: origin
      ? {
          "@type": "ImageObject",
          url: origin + "/og.png",
          width: 1200,
          height: 630,
        }
      : undefined,
  }

  const faqPage = {
    "@type": "FAQPage",
    url: pageUrl,
    inLanguage: "en",
    mainEntity: faq.map(([name, text]) => ({
      "@type": "Question",
      name,
      acceptedAnswer: { "@type": "Answer", text },
    })),
  }

  return {
    "@context": "https://schema.org",
    "@graph": [organization, website, webPage, software, faqPage],
  }
}
