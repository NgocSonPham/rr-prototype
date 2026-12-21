import { createHash, randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { extname } from "node:path"
import { IS_RELEASE } from "@/lib/release"
import { categories, classify, tagsOf, type Asset, type Access } from "@/lib/assets"

type Row = Asset & { object_path: string; bucket: string }
const bucketName = "rr-assets"
const pageSize = 24
const columns = "id,name,category,origin,bytes,mime,tags,created_at,linked,used,managed"
const maxSize = 40 * 1024 * 1024
const uuid = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")
const fail = (error: string, status = 400) => Response.json({ error }, { status })
const denied = () => fail("Access denied. Check your membership and reopen the current project.", 403)
const unavailable = () =>
  fail("Storage is unavailable. Check the connection and available space, then retry.", 503)
const done = (message: string) => Response.json({ message })

function displayAsset(item: Asset) {
  return item.origin === "Brand Kit" && !item.managed
    ? { ...item, name: item.name.replace(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}-/i, "") }
    : item
}

// Only sign the visible page. Never send catalog paths or storage bucket names to the browser.
async function previewUrls(db: SupabaseClient, rows: Row[]) {
  const urls: Record<string, string> = {}
  await Promise.all([bucketName, "campaign-files"].map(async bucket => {
    const paths = new Map(rows.filter(r => r.bucket === bucket).map(r => [r.object_path, r.id]))
    if (!paths.size) return
    const signed = await db.storage.from(bucket).createSignedUrls([...paths.keys()], 300)
    if (signed.error) throw signed.error
    for (const item of signed.data) {
      const id = item.path && paths.get(item.path)
      if (id && item.signedUrl) urls[id] = item.signedUrl
    }
  }))
  return urls
}

export async function POST(request: Request) {
  if (IS_RELEASE) return fail("Unavailable", 404)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) return denied()
  if (!url || !key || !service) return unavailable()
  if (Number(request.headers.get("content-length")) > maxSize + 65536)
    return fail("Choose a file up to 40 MB.")
  try {
    const client = createClient(url, key, { global: { headers: { Authorization: authorization } } })
    const {
      data: { user },
    } = await client.auth.getUser(authorization.slice(7))
    if (!user) return denied()
    const body = request.headers.get("content-type")?.startsWith("multipart/form-data")
      ? Object.fromEntries(await request.formData())
      : await request.json()
    const { company, library, action, id } = body
    const project = body.project || null
    const shared = library === "company"
    if (
      user.id !== body.user ||
      !uuid(company) ||
      (project && !uuid(project)) ||
      (!shared && (library !== "project" || !project))
    )
      return denied()
    const folder = body.folder === "" ? null : body.folder ?? null
    if (folder !== null && !uuid(folder)) return fail("Invalid folder.")
    if (["mkdir", "move", "renameFolder", "removeFolder"].includes(action)) {
      const { folderIds = [], fileIds = [] } = body
      const title = typeof body.name === "string" ? body.name.trim() : ""
      if (![folderIds, fileIds].every(ids => Array.isArray(ids) && ids.every(uuid)) ||
        folderIds.length + fileIds.length > 100) return fail("Invalid selection.")
      if ((action === "mkdir" || action === "renameFolder") && (!title || title.length > 120))
        return fail("Use a folder name of 1–120 characters.")
      // The authenticated RPC checks current permissions and moves the entire selection atomically.
      const { error } = await client.rpc("organize_assets", {
        company, project, shared, operation: action, destination: folder,
        folder_ids: folderIds, file_ids: fileIds, title,
      })
      if (!error) return done(action === "move" ? "Selection moved." : action === "mkdir" ? "Folder created." :
        action === "renameFolder" ? "Folder renamed." : "Folder deleted.")
      if (error.code === "42501") return denied()
      if (error.code === "23505") return fail("A folder with that name already exists here.", 409)
      if (error.code === "23503") return fail("Only empty folders can be deleted.", 409)
      if (error.code === "22023") return fail("A folder cannot be moved into itself or its subfolders.")
      if (error.code === "23514") return fail("Choose a name without slashes or control characters.")
      return unavailable()
    }
    const { data, error } = await client.rpc("asset_access", { company, project })
    if (error) return unavailable()
    const access = data as Access & { read_company: boolean }
    if (!access || (shared && !access.read_company)) return denied()
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const catalog = () => db.rpc("asset_catalog", { company, project, shared })
    const storage = db.storage.from(bucketName)
    const assets = db.from("library_assets")
    const writable = shared ? access.edit_company : access.edit_project
    const manager = shared ? access.manage_company : access.manage_project
    if (action === "previewIdentity") {
      if (!shared || !access.read_company) return denied()
      const brand = await db.from("company_brand_setup").select("kit").eq("org_id", company).maybeSingle()
      if (brand.error) return unavailable()
      const kit = brand.data?.kit
      const name = kit?.profile?.name?.value
      const tagline = kit?.studio?.tagline
      const id = kit?.gallery?.logos?.[0]?.assetId
      let logoUrl: string | undefined
      if (uuid(id)) {
        const logo = await assets.select("object_path").eq("org_id", company).is("project_id", null)
          .eq("id", id).in("mime", ["image/png", "image/jpeg", "image/webp"]).maybeSingle()
        if (logo.data?.object_path) {
          const signed = await storage.createSignedUrl(logo.data.object_path, 300)
          logoUrl = signed.data?.signedUrl
        }
      }
      return Response.json({
        name: typeof name === "string" ? name.trim() : undefined,
        tagline: typeof tagline === "string" ? tagline.trim() : undefined,
        logoUrl,
      })
    }
    if (action === "list") {
      const page = Number.isSafeInteger(body.page) && body.page > 0 ? body.page : 0
      const order = body.sort === "name" ? "name" : body.sort === "size" ? "bytes" : "created_at"
      const text = String(body.query ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[\\%_*]/g, (token) => "\\" + token)
      if (body.folder !== undefined && !body.linkedOnly && !body.brandImages) {
        const { data, error } = await db.rpc("browse_assets", {
          company, project, shared, folder, search_term: "%" + text + "%",
          category_filter: String(body.filter ?? ""), ordering: order,
          page_no: Math.min(page, 1000000), folders_only: body.foldersOnly === true,
        })
        if (error || !data) return unavailable()
        if (!data.valid) return fail("Folder no longer available. Return to the library.", 404)
        const rows = data.items as Row[]
        const media = rows.filter(row => /^(image|video)\//.test(row.mime))
        const urls = await previewUrls(db, media).catch(() => undefined)
        const items = rows.map(({id,name,category,origin,bytes,mime,tags,created_at,linked,used,managed,inBrandKit}) =>
          displayAsset({id,name,category,origin,bytes,mime,tags,created_at,linked,used,managed,inBrandKit}))
        return Response.json({ folders: data.folders, trail: data.trail, more: data.more, access, items, urls })
      }
      let query = catalog().select(columns)
      const brandFiles = new Set<string>()
      if (shared) {
        const refs = await db.from("company_brand_files").select("asset_id").eq("org_id", company)
        if (refs.error) return unavailable()
        for (const ref of refs.data) brandFiles.add(ref.asset_id)
      }
      if (body.filter === "brand") {
        if (!brandFiles.size) return Response.json({ items: [], more: false, access })
        query = query.in("id", [...brandFiles])
      } else if (body.filter) query = query.eq("category", body.filter)
      if (body.brandImages) {
        query = query.eq("managed", true).in("mime", ["image/png", "image/jpeg", "image/webp"]).lte("bytes", 5242880)
      }
      if (body.linkedOnly) query = query.eq("linked", true)
      if (text) query = query.ilike("search_text", `%${text}%`)
      const result = await query
        .order(order, { ascending: order === "name" })
        .order("id")
        .range(page * pageSize, page * pageSize + pageSize)
      if (result.error || !Array.isArray(result.data)) return unavailable()
      return Response.json({
        items: result.data.slice(0, pageSize).map((item) => ({
          ...displayAsset(item),
          inBrandKit: brandFiles.has(item.id),
        })),
        more: result.data.length > pageSize,
        access,
      })
    }
    if (action === "sign") {
      if (!Array.isArray(body.ids) || body.ids.length > pageSize || !body.ids.every(uuid)) return denied()
      const { data: rows, error } = await catalog().select("id,object_path,bucket").in("id", body.ids)
      if (error) return unavailable()
      const urls = await previewUrls(db, rows as Row[])
      return Response.json({ urls })
    }
    if (action === "brandMark") {
      if (!shared) return denied()
      const { data: row, error } = await db
        .from("company_brand_setup")
        .select("kit")
        .eq("org_id", company)
        .maybeSingle()
      if (error) return unavailable()
      const kit = row?.kit as {
        profile?: { color?: { value?: string } }
        gallery?: {
          logos?: Array<{ assetId?: string }>
          images?: Array<{ assetId?: string }>
        }
      } | null
      const rawColor = kit?.profile?.color?.value
      const color =
        typeof rawColor === "string" && /^#[0-9a-f]{3,8}$/i.test(rawColor.trim())
          ? rawColor.trim()
          : null
      const logoAssetId = kit?.gallery?.logos?.find((item) => uuid(item?.assetId))?.assetId
      const coverAssetId = kit?.gallery?.images?.find((item) => uuid(item?.assetId))?.assetId
      const signAsset = async (assetId?: string): Promise<string | null> => {
        if (!assetId) return null
        const { data: assetRow } = await catalog()
          .select("id,object_path,bucket")
          .eq("id", assetId)
          .maybeSingle()
        if (!assetRow) return null
        const signed = await db.storage
          .from((assetRow as Row).bucket)
          .createSignedUrl((assetRow as Row).object_path, 3600)
        return !signed.error && signed.data?.signedUrl ? signed.data.signedUrl : null
      }
      const [logoUrl, coverUrl] = await Promise.all([signAsset(logoAssetId), signAsset(coverAssetId)])
      return Response.json({ logoUrl, color, coverUrl })
    }
    let name: string, mime: string, category: string, tags: string[], origin: string, bytes: Buffer
    let copyKey: string | null = null
    let destination = shared ? null : project
    if (action === "upload") {
      if (!writable) return denied()
      const file = body.file
      if (!(file instanceof File) || !file.size || file.size > maxSize)
        return fail("Choose a nonempty file up to 40 MB.")
      const kind = classify(file.name, file.type)
      if (!kind) return fail("Unsupported file or mismatched format. Choose an image, video or document.")
      name = file.name
      mime = file.type
      category = categories.includes(body.category) ? body.category : kind
      tags = tagsOf(body.tags)
      origin = "Upload"
      bytes = Buffer.from(await file.arrayBuffer())
      if (mime.startsWith("font/")) {
        const signatures: Record<string,string> = {
          "font/ttf": "00010000", "font/otf": "4f54544f", "font/woff": "774f4646", "font/woff2": "774f4632",
        }
        if (bytes.length < 12 || bytes.length > 5242880 || bytes.subarray(0,4).toString("hex") !== signatures[mime])
          return fail("Choose a valid font file up to 5 MB.")
      }
    } else {
      if (!uuid(id)) return denied()
      const result = await catalog().eq("id", id).maybeSingle()
      if (result.error) return unavailable()
      const row = result.data as Row | null
      if (!row) return denied()
      const source = db.storage.from(row.bucket)
      if (action === "download") {
        const signed = await source.createSignedUrl(row.object_path, 60, { download: row.name })
        return signed.error ? unavailable() : Response.json({ url: signed.data.signedUrl })
      }
      if (action === "use" || action === "detach") {
        if (!shared || !project || !access.use || !row.managed) return denied()
        const refs = db.from("asset_references")
        const keys = { project_id: project, asset_id: id }
        const result = action === "use" ? await refs.upsert(keys) : await refs.delete().match(keys)
        if (result.error) return unavailable()
        return done(
          action === "use"
            ? "Attached to this project. The file stays in Company Assets."
            : "Detached from this project.",
        )
      }
      if (action === "rename" || action === "remove") {
        if (!row.managed || !writable) return denied()
        if (action === "rename") {
          const next = String(body.name ?? "").trim()
          if (
            !next ||
            next.length > 255 ||
            /[\\/\r\n]/.test(next) ||
            next.lastIndexOf(".") <= 0 ||
            extname(next).toLowerCase() !== extname(row.name).toLowerCase()
          )
            return fail("Keep the original extension and use a valid file name.")
          const renamed = await assets
            .update({ name: next })
            .match({ id, org_id: company, object_path: row.object_path })
            .select("id")
            .single()
          return renamed.error ? unavailable() : done("Asset renamed.")
        }
        if (!manager) return denied()
        const removed = await assets
          .delete()
          .match({ id, org_id: company, object_path: row.object_path })
          .select("id")
          .single()
        if (removed.error?.code === "23503") return fail("This file is in use. Remove it from the Brand Kit or linked projects first.", 409)
        if (removed.error) return unavailable()
        const deleted = await storage.remove([row.object_path])
        return deleted.error
          ? fail("Removed from the library, but storage cleanup failed.", 503)
          : done("Asset removed.")
      }
      if (
        !project ||
        !(
          (action === "clone" && shared && access.clone) ||
          (action === "publish" && !shared && access.publish)
        )
      )
        return denied()
      if (row.bytes > maxSize) return fail("Copies are limited to 40 MB.")
      const read = await source.download(row.object_path)
      if (read.error || !read.data.size || read.data.size > maxSize)
        return fail("Could not read the source. Check file access and retry.", 409)
      bytes = Buffer.from(await read.data.arrayBuffer())
      destination = shared ? project : null
      name = row.name
      mime = row.mime
      tags = row.tags
      category = row.category
      origin = shared ? "Cloned from Company Assets" : "Published from Project Assets"
      copyKey = [company, destination ?? "company", id, hash(bytes)].join(":")
    }
    const success =
      action === "publish"
        ? "Published to Company Assets."
        : action === "clone"
          ? "Cloned to Project Assets."
          : "Uploaded."
    const existing = async () => {
      if (!copyKey) return false
      const { data } = await assets.select("object_path").eq("copy_key", copyKey).maybeSingle()
      if (!data) return false
      const stored = await storage.download(data.object_path)
      return !!stored.data && hash(Buffer.from(await stored.data.arrayBuffer())) === hash(bytes)
    }
    if (await existing()) return done(success)
    const path = [company, destination ?? "company", randomUUID()].join("/")
    const uploaded = await storage.upload(path, bytes, { contentType: mime })
    if (uploaded.error) return unavailable()
    // Re-check membership after the slow Storage operations, before making the copy visible.
    const verified = await storage.download(path)
    if (!verified.data || hash(Buffer.from(await verified.data.arrayBuffer())) !== hash(bytes)) {
      await storage.remove([path])
      return unavailable()
    }
    const fresh = await client.rpc("asset_access", { company, project })
    const permission = action === "upload" ? (shared ? "edit_company" : "edit_project") : action
    if (fresh.error || !fresh.data?.[permission]) {
      await storage.remove([path])
      return fresh.error ? unavailable() : denied()
    }
    const assetId = randomUUID()
    const inserted = await assets.insert({
      id: assetId,
      name,
      mime,
      category,
      tags,
      origin,
      bytes: bytes.length,
      org_id: company,
      project_id: destination,
      folder_id: action === "upload" ? folder : null,
      object_path: path,
      copy_key: copyKey,
    })
    if (!inserted.error) return Response.json({ message: success, id: assetId })
    // Never delete bytes on ambiguous network errors where the insert may have committed.
    if (/^[0-9A-Z]{5}$/.test(inserted.error.code)) await storage.remove([path])
    if (inserted.error.code === "23505") {
      if (await existing()) return done(success)
    }
    return unavailable()
  } catch {
    return unavailable()
  }
}
