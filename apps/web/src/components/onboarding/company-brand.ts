import { audience, demoBrandDrafts, demoProject, imagery, positioning, rule, voice } from "@/lib/mock/demo-onboarding"
import { runDemo } from "@/lib/mock/demo-runner"
import { z } from "zod"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { assetRequest } from "@/lib/data/assets"
import { invalidateCompanyBrandMark } from "../../lib/company-brand-mark"
import { createProject, labels, type Project } from "./brand/adapter"
import { gallery, readImage, writeImage, type BrandImage, type Gallery } from "./brand/media"
import { createInitialStudio, isConceptLogo, type BrandStudioState } from "./brand/studio-engine"

const field = z.object({
  value: z.string(),
  source: z.string(),
  version: z.number(),
  edited: z.boolean().optional(),
  accents: z.array(z.string()).optional(),
})
const photos = z.array(z.object({ assetId: z.uuid(), name: z.string() })).max(3)
const interviewKeySchema = z.enum(["offer", "audience", "voice", "goal"])
const logoSymbolSchema = z.enum(["letter", "grain", "book", "leaf", "sun", "spark"])
const logoTreatmentSchema = z.union([z.literal(0), z.literal(1), z.literal(2)])
const studioSchema = z.object({
  customDirection: z.string().max(240).optional(),
  themeIndex: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  asked: z.array(interviewKeySchema).max(4),
  skipped: z.array(interviewKeySchema).max(4),
  inferred: z.array(z.enum(["audience", "voice"])).max(2).optional(),
  audienceGroups: z.array(z.string().max(120)).max(12).optional(),
  audienceCustom: z.string().max(250).optional(),
  logoMode: z.enum(["unset", "uploaded", "concept", "deferred"]),
  logoSymbol: logoSymbolSchema.optional(),
  logoTreatment: logoTreatmentSchema.optional(),
  logoBrief: z.string().max(240).optional(),
  logoTrials: z
    .array(
      z.object({
        id: z.string().max(64),
        brief: z.string().max(240),
        symbol: logoSymbolSchema,
        treatment: logoTreatmentSchema,
        frame: z.union([z.literal(1), z.literal(2)]),
      }),
    )
    .max(2)
    .optional(),
  activeTrialIndex: z.number().int().min(0).max(1).nullable().optional(),
  conceptAssetId: z.uuid().optional(),
  conceptSignature: z.string().max(160).optional(),
  clearSpace: z.enum(["", "half", "W"]).optional(),
  minPx: z.string().max(12).optional(),
  minMm: z.string().max(12).optional(),
  inkColor: z.string().max(16).optional(),
  bgRule: z.string().max(400).optional(),
  iconRule: z.string().max(240).optional(),
  gridRule: z.string().max(240).optional(),
  voiceExample: z.string().max(600).optional(),
  typeface: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("google") }),
    z.object({ kind: z.literal("upload"), assetId: z.string().uuid() }),
  ]).optional(),
  tagline: z.string().max(200).optional(),
  goal: z.string().max(200).optional(),
  socialDrafts: z.partialRecord(z.enum(["fb", "li", "ig"]), z.string().max(2000)).optional(),
  emailDraft: z.string().max(3000).optional(),
  heroDraft: z.string().max(1200).optional(),
  sourceSummaries: z
    .array(
      z.object({
        kind: z.enum(["url", "pdf", "logo", "image"]),
        label: z.string().max(200),
        detail: z.string().max(200),
      }),
    )
    .max(16)
    .optional(),
})
const snapshot = z.object({
  profile: z.partialRecord(z.enum(Object.keys(labels) as (keyof typeof labels)[]), field),
  gallery: z.object({ logos: photos, images: photos }),
  font: z.string().optional(),
  direction: z.record(z.string(), z.string()).optional(),
  studio: studioSchema.optional(),
})
export type CompanyBrand = { revision: number; saved?: Project }
export type SavedCompanyBrandResult = {
  revision: number
  gallery?: Gallery
  studio?: BrandStudioState
}
const scope = (user: string, company: string) => ({
  user,
  company,
  project: null,
  library: "company" as const,
})

const brandKey = (org: string) => `rr:demo:brand:${org}`
const fieldValue = (value: string) => ({ value, source: "workoptional.ai", version: 1 })
const image = (name: string) => ({ name, id: `/demo/workoptional/${name}` })

export function demoBrand(org: string): Project {
  return {
    ...createProject("demo-brand-workoptional", org),
    name: "WorkOptional.ai", version: 1, step: "review", font: "Inter",
    studio: createInitialStudio({ ...demoBrandDrafts, inkColor: "#0F172A", goal:"Join the Book 2 launch list at workoptional.ai/book", logoMode: "uploaded", tagline: "Automate work. Amplify life." }),
    urls: [demoProject.website], notes: demoProject.description,
    gallery: { logos: [image("logo-wave.png")], images: imagery.map(image) },
    profile: {
      name: fieldValue("WorkOptional.ai"),
      tagline: fieldValue("Automate work. Amplify life."),
      title: fieldValue(demoProject.name),
      authors: fieldValue("San Eng, Dr. Felix Arndt and Alvin Foo"),
      launchDate: fieldValue("23 Feb 2027"),
      ctaLink: fieldValue(demoProject.references),
      description: fieldValue(positioning),
      offer: fieldValue("Join the Book 2 launch list. Net proceeds go to charity."),
      audience: fieldValue(audience), voice: fieldValue(voice), avoid: fieldValue(rule),
      language: fieldValue("English"),
      color: { ...fieldValue("#E11D48"), accents: ["#0F172A", "#0EA5E9"] },
    },
  }
}

export async function openBrand(uid: string, org: string, editing: boolean): Promise<CompanyBrand | null> {
  if (IS_MOCK) {
    if (!editing) return null
    try {
      const saved = localStorage.getItem(brandKey(org))
      if (saved) {
        const kit: CompanyBrand = JSON.parse(saved)
        if (kit.saved) {
          kit.saved.studio = createInitialStudio({
            ...demoBrandDrafts, tagline: kit.saved.profile.tagline?.value,
            ...kit.saved.studio,
          })
          return kit
        }
      }
    } catch { /* Use the original profile when storage is unavailable. */ }
    return { revision: 2, saved: demoBrand(org) }
  }
  const { data, error } = await getClient()!.rpc(
    "company_brand_state" as never,
    { company: org, editing } as never,
  )
  if (error) throw Error("We couldn’t open your Brand Kit. Please try again.")
  if (!data) return null
  const { start, revision, kit } = z
    .object({ start: z.boolean(), revision: z.number(), kit: snapshot.nullable() })
    .parse(data)
  if (!start) return null
  if (!kit) return { revision }
  const saved: Project = {
    ...createProject(crypto.randomUUID(), org),
    profile: kit.profile,
    version: 1,
    step: "review",
    font: kit.font,
    direction: kit.direction,
    studio: kit.studio as BrandStudioState | undefined,
  }
  const restore = (items: z.infer<typeof photos>) =>
    Promise.all(
      items.map(async (item) => {
        try {
          const { url } = await assetRequest<{ url: string }>(scope(uid, org), "download", { id: item.assetId })
          const response = await fetch(url)
          if (!response.ok) throw Error("We couldn’t load an image in your Brand Kit.")
          const blob = await response.blob()
          return {
            ...(await writeImage(saved, new File([blob], item.name, { type: blob.type }))),
            assetId: item.assetId,
          }
        } catch {
          // Keep the reference and its position so a failed read never silently changes the primary logo.
          return { ...item, id: crypto.randomUUID(), unavailable: true }
        }
      }),
    )
  saved.gallery = { logos: await restore(kit.gallery.logos), images: await restore(kit.gallery.images) }
  return { revision, saved }
}

export async function saveCompanyBrand(
  uid: string,
  org: string,
  revision: number,
  p?: Project,
  report?: (label: string) => void,
): Promise<SavedCompanyBrandResult> {
  if (IS_MOCK) {
    await runDemo(["Checking brand guidelines…", "Saving WorkOptional.ai Brand Kit…"], report)
    if (!p) return { revision }
    const next = { revision: revision + 1, saved: p }
    localStorage.setItem(brandKey(org), JSON.stringify(next))
    return { revision: next.revision, gallery: p.gallery, studio: p.studio }
  }
  let draft = null
  let savedGallery: Gallery | undefined
  let savedStudio = p?.studio
  if (p) {
    const upload = async (items: BrandImage[], category: string) => {
      const refs: { assetId: string; name: string }[] = []
      const updated: BrandImage[] = []
      for (const image of items) {
        let assetId = image.assetId
        if (!assetId) {
          const blob = await readImage(p, image)
          if (!blob) throw Error("Please add the missing image again or remove it.")
          const file = new File([blob], image.name, { type: blob.type })
          const result = await assetRequest<{ id: string }>(scope(uid, org), "upload", {
            file,
            category,
            tags: "Brand Kit",
          })
          assetId = result.id
        }
        refs.push({ assetId, name: image.name })
        updated.push({ ...image, assetId })
      }
      return { refs, updated }
    }
    const { logos, images } = gallery(p)
    if ([...logos, ...images].some(item => item.unavailable))
      throw Error("Reload, replace or remove unavailable images before saving.")
    const uploadedLogos = await upload(logos, "Logo")
    const uploadedImages = await upload(images, "Image")
    savedGallery = { logos: uploadedLogos.updated, images: uploadedImages.updated }
    if (savedStudio?.logoMode === "concept") {
      const conceptLogo = uploadedLogos.updated.find((item) => isConceptLogo(item, savedStudio))
      if (conceptLogo?.assetId) {
        savedStudio = { ...savedStudio, conceptAssetId: conceptLogo.assetId }
      }
    }
    draft = snapshot.parse({
      profile: p.profile,
      font: p.font,
      direction: p.direction,
      ...(savedStudio ? { studio: savedStudio } : {}),
      gallery: {
        logos: uploadedLogos.refs,
        images: uploadedImages.refs,
      },
    })
  }
  const { error } = await getClient()!.rpc(
    "save_company_brand" as never,
    { company: org, draft, expected: revision } as never,
  )
  if (error)
    throw Error(
      error.code === "40001"
        ? "A teammate saved changes. Reopen the Brand Kit to review them."
        : error.code === "23503"
          ? "A selected file is unavailable. Replace it or remove it from the Brand Kit and save again."
          : "We couldn’t save your Brand Kit. Please try again.",
    )
  invalidateCompanyBrandMark(org)
  return { revision: p ? revision + 1 : revision, gallery: savedGallery, studio: savedStudio }
}

/**
 * Ensures the signed-in user has a personal assistant profile ("Ikigai" by default)
 * before opening Company Chat Home from BA 07 (07-14), without overwriting any
 * existing assistant name (revision=0 conflicts safely if a profile already exists).
 */
export async function ensureCompanyAssistant(orgId: string): Promise<void> {
  if (IS_MOCK) return
  try {
    const client = getClient()
    const token = (await client?.auth.getSession())?.data.session?.access_token
    if (!token) return
    await fetch("/api/assistant", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        org: orgId,
        project: null,
        action: {
          op: "profile",
          name: "Ikigai",
          avatar: 0,
          bio: "",
          revision: 0,
        },
      }),
    })
  } catch {
    // Non-blocking: Chat Home will still render cleanly if network is momentarily unavailable.
  }
}
