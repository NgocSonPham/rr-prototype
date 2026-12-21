import type { Access, Asset, Category, Scope } from "../assets"

type DemoFolder = {
  id: string
  name: string
  parent_id: string | null
  created_at: string
}

type DemoAssetRecord = Asset & {
  url: string
  folder_id: string | null
}

const DEMO_FOLDERS_SEED: DemoFolder[] = [
  { id: "fld-brand", name: "Brand Identity", parent_id: null, created_at: "2026-12-01T08:00:00Z" },
  { id: "fld-book2", name: "Book 2 Launch", parent_id: null, created_at: "2026-12-03T08:00:00Z" },
  { id: "fld-campaign", name: "Campaign Creative", parent_id: null, created_at: "2026-12-05T08:00:00Z" },
  { id: "fld-authors", name: "Authors & Keynotes", parent_id: null, created_at: "2026-12-07T08:00:00Z" },
  { id: "fld-crew", name: "AI Crew & Art", parent_id: null, created_at: "2026-12-09T08:00:00Z" },
]

function makeAsset(
  id: string,
  name: string,
  url: string,
  category: Category,
  folderId: string,
  tags: string[],
  bytes: number,
  createdAt: string,
  mime = "image/jpeg",
): DemoAssetRecord {
  return {
    id,
    name,
    url,
    category,
    origin: "Uploaded",
    bytes,
    mime,
    tags,
    created_at: createdAt,
    linked: false,
    used: category === "Logo" || folderId === "fld-book2",
    managed: false,
    folder_id: folderId,
  }
}

const DEMO_ASSETS_SEED: DemoAssetRecord[] = [
  makeAsset("ast-logo-wave", "workoptional-logo-wave.png", "/demo/workoptional/logo-wave.png", "Logo", "fld-brand", ["logo", "brand", "workoptional"], 48200, "2026-12-01T09:00:00Z", "image/png"),
  makeAsset("ast-book2-cover", "book2-cover.jpg", "/demo/workoptional/book2-cover.jpg", "Product", "fld-book2", ["book2", "cover", "launch"], 186400, "2026-12-03T09:00:00Z"),
  makeAsset("ast-book2-moonlit", "book2-moonlit-launch.jpg", "/demo/workoptional/book2-moonlit-launch.jpg", "Product", "fld-book2", ["book2", "hero", "launch"], 214000, "2026-12-03T10:00:00Z"),
  makeAsset("ast-book2-early", "book2-early-reader.jpg", "/demo/workoptional/book2-early-reader.jpg", "Product", "fld-book2", ["book2", "reader", "social"], 164200, "2026-12-04T09:00:00Z"),
  makeAsset("ast-book2-desk", "book2-reading-desk.jpg", "/demo/workoptional/book2-reading-desk.jpg", "Product", "fld-book2", ["book2", "desk", "editorial"], 179100, "2026-12-04T11:00:00Z"),
  makeAsset("ast-book2-three", "book2-three-books.jpg", "/demo/workoptional/book2-three-books.jpg", "Product", "fld-book2", ["book2", "collection"], 192300, "2026-12-05T09:00:00Z"),
  makeAsset("ast-camp-01", "wo-campaign-01-inside-woagentos.jpg", "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg", "Output", "fld-campaign", ["campaign", "agentos"], 158000, "2026-12-06T08:00:00Z"),
  makeAsset("ast-camp-02", "wo-campaign-02-your-ai-chief-of-staff.jpg", "/demo/workoptional/wo-campaign-02-your-ai-chief-of-staff.jpg", "Output", "fld-campaign", ["campaign", "chief-of-staff"], 162400, "2026-12-06T09:00:00Z"),
  makeAsset("ast-camp-03", "wo-campaign-03-meet-your-2ndbrain.jpg", "/demo/workoptional/wo-campaign-03-meet-your-2ndbrain.jpg", "Output", "fld-campaign", ["campaign", "brain"], 154800, "2026-12-06T10:00:00Z"),
  makeAsset("ast-camp-04", "wo-campaign-04-humans-make-the-final-call.jpg", "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg", "Output", "fld-campaign", ["campaign", "approvals", "human-in-loop"], 171200, "2026-12-06T11:00:00Z"),
  makeAsset("ast-camp-05", "wo-campaign-05-the-reading-ritual.jpg", "/demo/workoptional/wo-campaign-05-the-reading-ritual.jpg", "Output", "fld-campaign", ["campaign", "reading"], 149500, "2026-12-07T08:00:00Z"),
  makeAsset("ast-camp-06", "wo-campaign-06-commandment-four.jpg", "/demo/workoptional/wo-campaign-06-commandment-four.jpg", "Output", "fld-campaign", ["campaign", "commandment"], 166900, "2026-12-07T09:00:00Z"),
  makeAsset("ast-camp-07", "wo-campaign-07-from-the-authors.jpg", "/demo/workoptional/wo-campaign-07-from-the-authors.jpg", "Output", "fld-campaign", ["campaign", "authors"], 159300, "2026-12-07T10:00:00Z"),
  makeAsset("ast-camp-08", "wo-campaign-08-a-day-with-ikicrew.jpg", "/demo/workoptional/wo-campaign-08-a-day-with-ikicrew.jpg", "Output", "fld-campaign", ["campaign", "crew"], 168400, "2026-12-07T11:00:00Z"),
  makeAsset("ast-camp-09", "wo-campaign-09-meet-alpha.jpg", "/demo/workoptional/wo-campaign-09-meet-alpha.jpg", "Output", "fld-campaign", ["campaign", "agent"], 151700, "2026-12-08T08:00:00Z"),
  makeAsset("ast-camp-10", "wo-campaign-10-meet-panda.jpg", "/demo/workoptional/wo-campaign-10-meet-panda.jpg", "Output", "fld-campaign", ["campaign", "agent"], 153900, "2026-12-08T09:00:00Z"),
  makeAsset("ast-camp-11", "wo-campaign-11-automate-work-amplify-life.jpg", "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg", "Output", "fld-campaign", ["campaign", "lifestyle"], 174200, "2026-12-08T10:00:00Z"),
  makeAsset("ast-camp-12", "wo-campaign-12-learn-transform-invest.jpg", "/demo/workoptional/wo-campaign-12-learn-transform-invest.jpg", "Output", "fld-campaign", ["campaign", "framework"], 163100, "2026-12-08T11:00:00Z"),
  makeAsset("ast-authors-meet", "authors-meet.jpg", "/demo/workoptional/authors-meet.jpg", "Team", "fld-authors", ["authors", "san-eng", "felix", "alvin"], 188200, "2026-12-09T08:00:00Z"),
  makeAsset("ast-san-bloomberg", "san-bloomberg.jpg", "/demo/workoptional/san-bloomberg.jpg", "Team", "fld-authors", ["san-eng", "press", "bloomberg"], 175600, "2026-12-09T09:00:00Z"),
  makeAsset("ast-san-keynote", "san-keynote-aef.jpg", "/demo/workoptional/san-keynote-aef.jpg", "Team", "fld-authors", ["san-eng", "keynote", "speaking"], 194500, "2026-12-09T10:00:00Z"),
  makeAsset("ast-crew-ikicrew", "crew-ikicrew.jpg", "/demo/workoptional/crew-ikicrew.jpg", "Image", "fld-crew", ["crew", "illustration"], 167800, "2026-12-10T08:00:00Z"),
  makeAsset("ast-art-moonbridge", "art-moonbridge.jpg", "/demo/workoptional/art-moonbridge.jpg", "Image", "fld-crew", ["editorial", "art"], 182000, "2026-12-10T09:00:00Z"),
  makeAsset("ast-art-roots", "art-roots-signals.jpg", "/demo/workoptional/art-roots-signals.jpg", "Image", "fld-crew", ["editorial", "signals"], 169400, "2026-12-10T10:00:00Z"),
  makeAsset("ast-art-source", "art-source-check.jpg", "/demo/workoptional/art-source-check.jpg", "Image", "fld-crew", ["editorial", "verification"], 161200, "2026-12-10T11:00:00Z"),
  makeAsset("ast-art-forecast", "art-verify-forecast.jpg", "/demo/workoptional/art-verify-forecast.jpg", "Image", "fld-crew", ["editorial", "forecast"], 158900, "2026-12-10T12:00:00Z"),
]

const folders: DemoFolder[] = [...DEMO_FOLDERS_SEED]
const assets: DemoAssetRecord[] = [...DEMO_ASSETS_SEED]

const DEMO_ACCESS: Access = {
  use: true,
  clone: true,
  publish: true,
  edit_project: true,
  edit_company: true,
  manage_project: true,
  manage_company: true,
}

function buildTrail(folderId: string | null): DemoFolder[] {
  const trail: DemoFolder[] = []
  let cursor = folderId
  while (cursor) {
    const found = folders.find((f) => f.id === cursor)
    if (!found) break
    trail.unshift(found)
    cursor = found.parent_id
  }
  return trail
}

export async function demoAssetRequest<T>(
  _scope: Scope,
  action: string,
  fields: Record<string, unknown> = {},
  onProgress?: (n: number) => void,
): Promise<T> {
  if (action === "brandMark") {
    return {
      logoUrl: "/demo/workoptional/logo-wave.png",
      color: "#E11D48",
      coverUrl: "/demo/workoptional/book2-moonlit-launch.jpg",
    } as T
  }

  if (action === "identity") {
    return {
      name: "WorkOptional.ai",
      tagline: "Own your time in the AI age",
      color: "#E11D48",
      logoUrl: "/demo/workoptional/logo-wave.png",
    } as T
  }

  if (action === "list") {
    const query = typeof fields.query === "string" ? fields.query.trim().toLowerCase() : ""
    const category = typeof fields.category === "string" && fields.category ? fields.category : null
    const folder = typeof fields.folder === "string" && fields.folder ? fields.folder : null
    const brandImages = fields.brandImages === true
    const foldersOnly = fields.foldersOnly === true

    const visibleFolders = folders
      .filter((f) => f.parent_id === folder)
      .filter((f) => (!query ? true : f.name.toLowerCase().includes(query)))
    const trail = buildTrail(folder)

    if (foldersOnly) {
      return { folders: visibleFolders, trail, more: false } as T
    }

    const filtered = assets.filter((item) => {
      if (!query && !category && !brandImages && folder !== null && item.folder_id !== folder) return false
      if (!query && !category && !brandImages && folder === null && item.folder_id !== null) {
        // Show top-level featured assets alongside folders when browsing root
        return item.category === "Logo" || item.folder_id === "fld-book2"
      }
      if (category && item.category !== category) return false
      if (brandImages && !item.mime.startsWith("image/")) return false
      if (query) {
        const hay = `${item.name} ${item.category} ${item.tags.join(" ")}`.toLowerCase()
        if (!hay.includes(query)) return false
      }
      return true
    })

    const urls: Record<string, string> = {}
    for (const item of filtered) urls[item.id] = item.url

    return {
      folders: query || category || brandImages ? [] : visibleFolders,
      trail,
      items: filtered,
      urls,
      more: false,
      access: DEMO_ACCESS,
    } as T
  }

  if (action === "sign") {
    const ids = Array.isArray(fields.ids) ? (fields.ids as string[]) : []
    const urls: Record<string, string> = {}
    for (const id of ids) {
      const found = assets.find((a) => a.id === id)
      if (found) urls[id] = found.url
    }
    return { urls } as T
  }

  if (action === "download") {
    const id = typeof fields.id === "string" ? fields.id : ""
    const found = assets.find((a) => a.id === id) ?? assets[0]
    return { url: found?.url ?? "/demo/workoptional/logo-wave.png" } as T
  }

  if (action === "upload") {
    onProgress?.(100)
    const file = fields.file instanceof File ? fields.file : null
    const id = `ast-demo-${Date.now()}`
    const url =
      file && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : "/demo/workoptional/book2-cover.jpg"
    const record: DemoAssetRecord = {
      id,
      name: file?.name ?? "uploaded-demo-asset.png",
      url,
      category: (typeof fields.category === "string" && fields.category ? fields.category : "Image") as Category,
      origin: "Uploaded",
      bytes: file?.size ?? 64000,
      mime: file?.type || "image/png",
      tags: typeof fields.tags === "string" ? fields.tags.split(",").map((s) => s.trim()).filter(Boolean) : ["demo"],
      created_at: new Date().toISOString(),
      linked: false,
      used: false,
      managed: false,
      folder_id: typeof fields.folder === "string" && fields.folder ? fields.folder : null,
    }
    assets.unshift(record)
    return { id, message: `Added ${record.name} to demo library.` } as T
  }

  if (action === "mkdir") {
    const name = typeof fields.name === "string" && fields.name.trim() ? fields.name.trim() : "New folder"
    const parent = typeof fields.folder === "string" && fields.folder ? fields.folder : null
    folders.push({ id: `fld-${Date.now()}`, name, parent_id: parent, created_at: new Date().toISOString() })
    return { message: `Created folder "${name}".` } as T
  }

  if (action === "rename") {
    const id = typeof fields.id === "string" ? fields.id : ""
    const name = typeof fields.name === "string" ? fields.name.trim() : ""
    const item = assets.find((a) => a.id === id)
    if (item && name) item.name = name
    return { message: "Renamed asset." } as T
  }

  if (action === "remove") {
    const id = typeof fields.id === "string" ? fields.id : ""
    const idx = assets.findIndex((a) => a.id === id)
    if (idx >= 0) assets.splice(idx, 1)
    return { message: "Removed asset from demo library." } as T
  }

  if (action === "renameFolder") {
    const id = typeof fields.folder === "string" ? fields.folder : ""
    const name = typeof fields.name === "string" ? fields.name.trim() : ""
    const found = folders.find((f) => f.id === id)
    if (found && name) found.name = name
    return { message: "Renamed folder." } as T
  }

  if (action === "removeFolder") {
    const id = typeof fields.folder === "string" ? fields.folder : ""
    const idx = folders.findIndex((f) => f.id === id)
    if (idx >= 0) folders.splice(idx, 1)
    return { message: "Removed folder." } as T
  }

  return { message: "Done (demo mode)." } as T
}
