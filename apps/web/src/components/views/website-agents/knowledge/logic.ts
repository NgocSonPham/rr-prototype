// The Knowledge tab's pure model: kinds and their words, search, the list
// view (filters, sort, counts), categories, the editor's link cleanup,
// the short meta line, status chips, the deep link from Inbox/Test and the
// import steps. Client-safe and unit-tested (logic.test.ts).

import {
  KNOWLEDGE_KINDS, KNOWLEDGE_LIMITS, type KnowledgeInput, type KnowledgeItem, type KnowledgeKind,
  type KnowledgeStatus, type UploadDetail, type UploadStatus, type UploadSummary, UPLOAD_MAX_BYTES,
} from "../../../../lib/website-agent/knowledge/types"
export { plainText, testFromQa } from "../../../../lib/website-agent/knowledge/test-source"

/** One item of a kind, for "+ Add knowledge" and the document header. */
export const KIND_SINGULAR: Record<KnowledgeKind, string> = {
  faq: "Q&A",
  product: "Product & price",
  policy: "Policy",
  page: "Page",
  note: "Fact or note",
}

export const KIND_ORDER: KnowledgeKind[] = ["faq", "product", "policy", "page", "note"]

/** What "+ Add knowledge" offers (pages come from the website, not by hand). */
export const ADDABLE_KINDS: KnowledgeKind[] = ["faq", "note", "product", "policy"]

/** The default category each kind is filed under, when the assistant still has it (new assistants start with these four). */
const KIND_CATEGORY: Partial<Record<KnowledgeKind, string>> = {
  faq: "Q&A", product: "Products & prices", policy: "Policies", note: "Notes",
}

/** Where a new item goes: the one category the list is filtered to, else its kind's default category, else none. */
export function newItemCategory(kind: KnowledgeKind, filtered: readonly string[], categories: readonly Pick<KnowledgeCategory, "id" | "name">[]): string | null {
  if (filtered.length === 1 && filtered[0] !== UNCATEGORIZED) return filtered[0]
  const name = KIND_CATEGORY[kind]
  if (!name) return null
  return categories.find((category) => category.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())?.id ?? null
}

/** Lowercase without accents, so "sach" finds "Sách". */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase()
}

/** Every word of the query appears in the title, the body or another way to ask. */
export function matchesQuery(item: Pick<KnowledgeItem, "title" | "body" | "questions">, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = fold(`${item.title}\n${item.questions.join("\n")}\n${item.body}`)
  return words.every((word) => haystack.includes(word))
}

// --- list view: search, filters, sort (one flat list) ----------------------------------

/** The Category filter value for items with no category. */
export const UNCATEGORIZED = "none"

/** Published: what visitors see. Draft: any change not published yet (new, edited or deleted). */
export type StatusFilter = "" | "published" | "draft" | "new" | "edited" | "deleted"
export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Not published yet" },
  { value: "new", label: "New" },
  { value: "edited", label: "Edited" },
  { value: "deleted", label: "Deleted" },
]

export type KnowledgeSort = "updated" | "title" | "oldest"
export const KNOWLEDGE_SORTS: { id: KnowledgeSort; label: string }[] = [
  { id: "updated", label: "Recently updated" },
  { id: "title", label: "Title A–Z" },
  { id: "oldest", label: "Oldest first" },
]

/** What the list shows. `categories` holds category ids and/or UNCATEGORIZED; [] is every category. */
export type KnowledgeView = { query: string; categories: string[]; type: "" | KnowledgeKind; status: StatusFilter; sort: KnowledgeSort }
export const ALL_KNOWLEDGE: KnowledgeView = { query: "", categories: [], type: "", status: "", sort: "updated" }

export function matchesStatus(item: Pick<KnowledgeItem, "status">, status: StatusFilter): boolean {
  if (!status) return true
  if (status === "published") return item.status === "unchanged"
  if (status === "draft") return item.status !== "unchanged"
  return item.status === status
}

export function matchesCategories(item: Pick<KnowledgeItem, "category_id">, categories: readonly string[]): boolean {
  return !categories.length || categories.includes(item.category_id ?? UNCATEGORIZED)
}

/** The list for a view: filtered, sorted, deleted items last. `known` lets an item of a deleted category count as uncategorized. */
export function viewItems<T extends KnowledgeItem>(items: readonly T[], view: KnowledgeView, known?: ReadonlySet<string>): T[] {
  const category = (item: T) => (item.category_id && (!known || known.has(item.category_id)) ? item.category_id : null)
  const found = items.filter((item) => matchesQuery(item, view.query) && (!view.type || item.kind === view.type)
    && matchesStatus(item, view.status) && matchesCategories({ category_id: category(item) }, view.categories))
  const order = (a: T, b: T) => view.sort === "title" ? a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id)
    : view.sort === "oldest" ? a.updated_at.localeCompare(b.updated_at) || a.id.localeCompare(b.id)
      : b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id)
  return found.sort((a, b) => Number(a.status === "deleted") - Number(b.status === "deleted") || order(a, b))
}

/** Counts for the filter popover: each facet counts the items the other filters (and the search) leave. */
export function viewCounts(items: readonly KnowledgeItem[], view: KnowledgeView, known?: ReadonlySet<string>) {
  const by = (patch: Partial<KnowledgeView>) => viewItems(items, { ...view, ...patch }, known)
  const typeBase = by({ type: "" })
  const statusBase = by({ status: "" })
  const categoryBase = by({ categories: [] })
  const category = (item: KnowledgeItem) => (item.category_id && (!known || known.has(item.category_id)) ? item.category_id : UNCATEGORIZED)
  const tally = <K extends string>(list: readonly KnowledgeItem[], key: (item: KnowledgeItem) => K) => {
    const counts: Partial<Record<K, number>> = {}
    for (const item of list) counts[key(item)] = (counts[key(item)] ?? 0) + 1
    return counts
  }
  return {
    types: { all: typeBase.length, ...tally(typeBase, (item) => item.kind) } as Partial<Record<KnowledgeKind | "all", number>>,
    statuses: Object.fromEntries(STATUS_FILTERS.map(({ value }) => [value, statusBase.filter((item) => matchesStatus(item, value)).length])) as Record<StatusFilter, number>,
    categories: tally(categoryBase, category) as Partial<Record<string, number>>,
  }
}

// --- categories ---------------------------------------------------------------------

export type KnowledgeCategory = { id: string; name: string; position: number }
export const CATEGORY_NAME_MAX = 60

/** Trimmed, single spaces. */
export function cleanCategoryName(name: string): string {
  return name.replace(/\s+/g, " ").trim()
}

/** Why a category name can't be used, or null. Names are unique ignoring case. */
export function categoryNameProblem(name: string, categories: readonly KnowledgeCategory[], exceptId?: string): string | null {
  const clean = cleanCategoryName(name)
  if (!clean) return "Give the category a name."
  if (clean.length > CATEGORY_NAME_MAX) return `Use at most ${CATEGORY_NAME_MAX} characters.`
  if (categories.some((category) => category.id !== exceptId && category.name.toLowerCase() === clean.toLowerCase())) return "There is already a category with that name."
  return null
}

/** Categories in the owner's order. */
export function sortCategories<T extends KnowledgeCategory>(categories: readonly T[]): T[] {
  return [...categories].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}

/** Move one category up (-1) or down (+1); positions are renumbered 0..n-1. */
export function moveCategory<T extends KnowledgeCategory>(categories: readonly T[], id: string, by: -1 | 1): T[] {
  const list = sortCategories(categories)
  const from = list.findIndex((category) => category.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= list.length) return list
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  return list.map((category, position) => ({ ...category, position }))
}

// --- markdown from the editor ----------------------------------------------------------

/**
 * A link whose text is its own address goes back to the plain address, the way
 * the owner wrote it: "[https://a.co](https://a.co)" → "https://a.co" (the
 * editor turns typed addresses into links, and the reader links them anyway).
 * Also "[a@b.co](mailto:a@b.co)" → "a@b.co". Other links are left alone.
 */
export function plainUrlLinks(markdown: string): string {
  return markdown.replace(/\[((?:[^\]\\]|\\.)+)\]\((<?)([^()\s>]+)>?\)/g, (whole, text: string, _angle: string, href: string) => {
    const shown = text.replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, "$1")
    return shown === href || `mailto:${shown}` === href ? shown : whole
  })
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "today", "yesterday", "12 Dec" or "12 Dec 2025". */
export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(now) - day(date)) / 86_400_000)
  if (diff === 0) return "today"
  if (diff === 1) return "yesterday"
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]}`
  return date.getFullYear() === now.getFullYear() ? base : `${base} ${date.getFullYear()}`
}

/** "Used in 41 answers · updated 12 Dec" — usage only when there is some. */
export function metaLine(item: Pick<KnowledgeItem, "usage_count" | "updated_at" | "status">, now = new Date()): string {
  const parts: string[] = []
  if (item.usage_count > 0) parts.push(`Used in ${item.usage_count} ${item.usage_count === 1 ? "answer" : "answers"}`)
  const when = shortDate(item.updated_at, now)
  if (item.status === "new") parts.push(when ? `added ${when}` : "just added")
  else if (when) parts.push(`updated ${when}`)
  const line = parts.join(" · ")
  return line.charAt(0).toUpperCase() + line.slice(1)
}

export type StatusChip = { label: string; tone: "new" | "edited" | "deleted"; hint: string }

/** A chip only when the draft differs from what visitors see now. */
export function statusChip(status: KnowledgeStatus): StatusChip | null {
  if (status === "new") return { label: "New", tone: "new", hint: "Added to the draft. Visitors see it after you publish." }
  if (status === "edited") return { label: "Edited", tone: "edited", hint: "Changed in the draft. Visitors still see the published text." }
  if (status === "deleted") return { label: "Deleted", tone: "deleted", hint: "Removed from the draft. Visitors still see it until you publish." }
  return null
}

/** `#website-agents:knowledge:new?q=<question>&a=<what it said>` (Inbox "Fix this answer", Test "Fix"). */
export function parseNewKnowledgeHash(hash: string): { question: string; answer: string } | null {
  const match = /^#website-agents:(?:knowledge|brain):new(?:\?(.*))?$/.exec(hash)
  if (!match) return null
  const params = new URLSearchParams(match[1] ?? "")
  return {
    question: (params.get("q") ?? "").trim().slice(0, KNOWLEDGE_LIMITS.title),
    answer: (params.get("a") ?? "").trim().slice(0, 2000),
  }
}

/** The fields an edit compares; questions order matters. */
export function sameInput(a: KnowledgeInput, b: KnowledgeInput): boolean {
  const qa = a.questions ?? []
  const qb = b.questions ?? []
  return a.kind === b.kind && a.title === b.title && a.body === b.body
    && qa.length === qb.length && qa.every((q, i) => q === qb[i])
}

/** Why the item cannot be saved yet, or null. */
export function inputProblem(input: KnowledgeInput): string | null {
  if (!input.title.trim()) return input.kind === "faq" ? "Write the customer's question." : "Give it a title."
  if (!input.body.trim()) return input.kind === "faq" ? "Write the answer." : "Write what the assistant should know."
  if (input.title.length > KNOWLEDGE_LIMITS.title) return `The title is longer than ${KNOWLEDGE_LIMITS.title} characters.`
  if (input.body.length > KNOWLEDGE_LIMITS.body) return `The text is longer than ${KNOWLEDGE_LIMITS.body.toLocaleString("en")} characters.`
  return null
}

/** Add another way to ask, trimmed and without duplicates. */
export function addQuestion(questions: readonly string[], value: string): string[] {
  const next = value.trim().slice(0, KNOWLEDGE_LIMITS.question)
  if (!next || questions.some((q) => fold(q) === fold(next)) || questions.length >= KNOWLEDGE_LIMITS.questions) return [...questions]
  return [...questions, next]
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** The import overlay's steps. */
export const IMPORT_STEPS = ["Uploading", "Reading", "Converting", "Ready"] as const

/** The step an upload is on (0-based), for the progress list and bar. */
export function importStep(status: UploadStatus | "uploading"): number {
  switch (status) {
    case "uploading":
    case "queued": return 0
    case "reading": return 1
    case "converting": return 2
    default: return 3
  }
}

export const UPLOAD_STATUS_LABEL: Record<UploadStatus, string> = {
  queued: "Uploading",
  reading: "Reading",
  converting: "Converting",
  ready: "Waiting for review",
  failed: "Failed",
  accepted: "Added to draft",
  discarded: "Discarded",
}

/** The file's extension when it can be imported, else null. */
export function importableExtension(name: string): "md" | "txt" | "pdf" | "docx" | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  if (ext === "markdown") return "md"
  return ext === "md" || ext === "txt" || ext === "pdf" || ext === "docx" ? ext : null
}

/** Only http(s) and mailto links survive in rendered knowledge. */
export function safeHref(href: string | null | undefined): string | undefined {
  if (!href) return undefined
  const value = href.trim()
  return /^(?:https?:\/\/|mailto:)/i.test(value) ? value : undefined
}

export const isKind = (value: unknown): value is KnowledgeKind =>
  typeof value === "string" && (KNOWLEDGE_KINDS as readonly string[]).includes(value)

// --- optimistic list edits -----------------------------------------------------------

/** Put `next` where `id` was; a new one goes after the draft's items, before deleted ones. Null removes. */
export function upsertItem<T extends Pick<KnowledgeItem, "id" | "status">>(items: readonly T[], id: string, next: T | null): T[] {
  const index = items.findIndex((item) => item.id === id)
  if (!next) return index < 0 ? [...items] : items.filter((item) => item.id !== id)
  if (index >= 0) return items.map((item, i) => (i === index ? next : item))
  const firstDeleted = items.findIndex((item) => item.status === "deleted")
  if (next.status === "deleted" || firstDeleted < 0) return [...items, next]
  return [...items.slice(0, firstDeleted), next, ...items.slice(firstDeleted)]
}

/** The item as it will look once the server has the edit. */
export function editedItem(item: KnowledgeItem, input: KnowledgeInput, now = new Date()): KnowledgeItem {
  return {
    ...item, ...input, questions: input.questions ?? item.questions,
    status: item.in_live ? "edited" : "new", in_draft: true, updated_at: now.toISOString(),
  }
}

/** A live item stays listed as deleted (it can be restored); a draft-only one disappears. */
export function deletedItem(item: KnowledgeItem): KnowledgeItem | null {
  return item.in_live ? { ...item, status: "deleted", in_draft: false } : null
}

/** A placeholder row while "create" is on its way. */
export function pendingItem(id: string, input: KnowledgeInput, now = new Date()): KnowledgeItem {
  return {
    id, revision_id: id, kind: input.kind, title: input.title, body: input.body, questions: input.questions ?? [],
    source: "manual", status: "new", in_live: false, in_draft: true, updated_at: now.toISOString(), updated_by: null, usage_count: 0,
    category_id: null,
  }
}

// --- importing several files ----------------------------------------------------------

/** One file of an import. `uploadId` exists once the server knows the file; `sent` once its bytes are stored. */
export type ImportJob = {
  key: number
  name: string
  size: number
  file?: File
  uploadId?: string
  sent?: boolean
  status: UploadStatus | "uploading" | "waiting"
  message?: string
  upload?: UploadDetail
}

/** Files one import takes at a time. */
export const MAX_FILES = 10

/** A file the importer can take, or the reason it can't. */
export function fileProblem(file: File): string | null {
  if (!importableExtension(file.name)) return "Only .md, .txt, .pdf and .docx files can be imported."
  if (file.size === 0) return "The file is empty."
  if (file.size > UPLOAD_MAX_BYTES) return `The file is ${formatBytes(file.size)}. The limit is 10 MB.`
  return null
}

/** A .json file is an agent bundle: it goes to the bundle import, on its own. */
export function isBundleFile(file: Pick<File, "name">): boolean {
  return /\.json$/i.test(file.name)
}

/** The bundle to open instead of reading files, or why the files can't go together. */
export function pickedBundle(files: readonly File[]): { bundle: File } | { error: string } | null {
  const bundles = files.filter(isBundleFile)
  if (!bundles.length) return null
  if (files.length > 1) return { error: "Import a .json bundle on its own, without other files." }
  return { bundle: bundles[0]! }
}

/** The files to read, or the reason none can be: a bad file among good ones is listed as failed instead. */
export function planJobs(files: readonly File[], firstKey = 0): { jobs: ImportJob[] } | { error: string } {
  if (files.length > MAX_FILES) return { error: `Choose up to ${MAX_FILES} files at a time.` }
  const jobs = files.map((file, index): ImportJob => {
    const problem = fileProblem(file)
    return problem
      ? { key: firstKey + index, name: file.name, size: file.size, status: "failed", message: problem }
      : { key: firstKey + index, name: file.name, size: file.size, file, status: "waiting" }
  })
  if (jobs.every((job) => job.status === "failed")) {
    return { error: jobs.length === 1 ? jobs[0]!.message! : jobs.map((job) => `${job.name}: ${job.message}`).join(" ") }
  }
  return { jobs }
}

/** An imported item's category: its kind's default, else Notes (pages and anything else), else none. */
export function importCategory(kind: KnowledgeKind, categories: readonly Pick<KnowledgeCategory, "id" | "name">[]): string | null {
  return newItemCategory(kind, [], categories) ?? newItemCategory("note", [], categories)
}

/** How an imported item relates to what the assistant already has. */
export type ImportMatch =
  | { state: "same"; id: string }
  | { state: "update"; id: string }
  | { state: "repeated" }

/**
 * Imported items that match one already in the knowledge, or an earlier one in
 * the same import, by title (case, accents and spacing ignored). Same title and
 * same text: "same" (left unticked). Same title, new text: "update" (a newer
 * version of the document: it replaces that item instead of adding another).
 */
export function importDuplicates(
  rows: readonly { key: string; title: string; body: string }[],
  existing: readonly Pick<KnowledgeItem, "id" | "title" | "body" | "status">[],
): Map<string, ImportMatch> {
  const norm = (title: string) => fold(title).replace(/\s+/g, " ").trim()
  const text = (body: string) => body.replace(/\s+/g, " ").trim()
  const known = new Map<string, Pick<KnowledgeItem, "id" | "body">>()
  for (const item of existing) if (item.status !== "deleted" && !known.has(norm(item.title))) known.set(norm(item.title), item)
  const seen = new Set<string>()
  const found = new Map<string, ImportMatch>()
  for (const row of rows) {
    const title = norm(row.title)
    if (!title) continue
    const match = known.get(title)
    if (seen.has(title)) found.set(row.key, { state: "repeated" })
    else if (match) found.set(row.key, { state: text(match.body) === text(row.body) ? "same" : "update", id: match.id })
    seen.add(title)
  }
  return found
}

/**
 * A file's name without its version marks, so "Pack V2.docx", "pack_v3 (1).docx"
 * and "Pack v3 final.pdf" read as the same file: "pack".
 */
export function fileStem(name: string): string {
  return fold(name).trim()
    .replace(/\.[a-z0-9]{1,5}$/, "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/(^|[^a-z0-9])v(?:ersion)?[\s_-]*\d+(?:\.\d+)*(?=$|[^a-z0-9])/g, " ")
    .replace(/(^|[^a-z0-9])(?:final|draft|latest|updated|copy|\d{6}|\d{8}|\d{4}-\d{2}-\d{2})(?=$|[^a-z0-9])/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim()
}

/** Something already there that an import takes away (ticked by default; the person can keep it). */
export type ImportRemoval = { key: string; id: string; what: "knowledge" | "rule"; title: string; body: string; from: string | null }

/**
 * What a newer version takes away: items added by an earlier copy of the same
 * file that this one no longer has. With `replaceAll`, every other item and
 * rule too (a full pack swap). Items this import matches (same or updated
 * title) and rules it writes again stay, so nothing is removed and added back.
 */
export function importRemovals({ current, history, items, kept, replaceAll, rules = [], newRules = [] }: {
  current: readonly Pick<UploadSummary, "id" | "file_name">[]
  history: readonly Pick<UploadSummary, "id" | "file_name" | "status">[]
  items: readonly Pick<KnowledgeItem, "id" | "title" | "body" | "status" | "source">[]
  /** Ids of items the import's rows match. */
  kept: ReadonlySet<string>
  replaceAll: boolean
  rules?: readonly { name: string; title: string; summary: string }[]
  /** Titles of the rules this import adds or replaces. */
  newRules?: readonly string[]
}): ImportRemoval[] {
  const stems = new Set(current.map((upload) => fileStem(upload.file_name)).filter(Boolean))
  const mine = new Set(current.map((upload) => upload.id))
  const earlier = new Map(history
    .filter((upload) => upload.status === "accepted" && !mine.has(upload.id) && stems.has(fileStem(upload.file_name)))
    .map((upload) => [`import:${upload.id}`, upload.file_name]))
  const removals: ImportRemoval[] = []
  for (const item of items) {
    if (item.status === "deleted" || kept.has(item.id)) continue
    const from = earlier.get(item.source)
    if (from || replaceAll) removals.push({ key: `item/${item.id}`, id: item.id, what: "knowledge", title: item.title, body: item.body, from: from ?? null })
  }
  if (replaceAll) {
    const norm = (title: string) => fold(title).replace(/\s+/g, " ").trim()
    const writing = new Set(newRules.map(norm))
    for (const rule of rules) {
      if (!writing.has(norm(rule.title))) removals.push({ key: `rule/${rule.name}`, id: rule.name, what: "rule", title: rule.title, body: rule.summary, from: null })
    }
  }
  return removals
}

/** The toast after an import, e.g. "Added to the draft: 12 items, 2 updates, 4 rules and 14 tests. Removed 3." */
export function importSummary(created: number, updated: number, rules: number, tests: number, removed = 0): string {
  const count = (n: number, one: string, many: string) => n > 0 ? `${n} ${n === 1 ? one : many}` : ""
  const parts = [count(created, "item", "items"), count(updated, "update", "updates"), count(rules, "rule", "rules"), count(tests, "test", "tests")].filter(Boolean)
  const gone = removed > 0 ? `Removed ${count(removed, "old item", "old items")}.` : ""
  if (!parts.length) return gone ? `Nothing new to add. ${gone}` : "Nothing new to add."
  const last = parts.pop()!
  return `Added to the draft: ${parts.length ? `${parts.join(", ")} and ${last}` : last}.${gone ? ` ${gone}` : ""}`
}
