// Which connected Facebook Page a project posts to. A project can connect
// several Pages; the app never silently takes the first one (11 Dec: the
// Moozie proposal said "Posts as Mozzie Toons"). Order: the Page the owner
// picked (meta.primary), else the only Page, else the one Page whose name
// matches the project's brand. Otherwise nobody is chosen and the owner picks.

export type PageLike = { id?: string; display_name: string | null; meta?: unknown }

export type PagePick<T> = { page: T; how: "primary" | "only" | "name" } | { page: null; how: "pick" | "none" }

/** "Mozzie Toons" → "mozzietoons", "Ngẫm để hiểu" → "ngamdehieu". */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
}

export function isPrimaryPage(meta: unknown): boolean {
  return typeof meta === "object" && meta !== null && (meta as Record<string, unknown>).primary === true
}

/** The one Page whose name is the brand's (exact after normalizing), or null when none or several match. */
export function pageMatchingBrand<T extends PageLike>(pages: readonly T[], brand: string | null | undefined): T | null {
  const want = normalizeName(brand ?? "")
  if (!want) return null
  const exact = pages.filter((p) => normalizeName(p.display_name ?? "") === want)
  return exact.length === 1 ? exact[0]! : null
}

export function pickFacebookPage<T extends PageLike>(pages: readonly T[], brand: string | null | undefined): PagePick<T> {
  if (pages.length === 0) return { page: null, how: "none" }
  const primary = pages.find((p) => isPrimaryPage(p.meta))
  if (primary) return { page: primary, how: "primary" }
  if (pages.length === 1) return { page: pages[0]!, how: "only" }
  const named = pageMatchingBrand(pages, brand)
  return named ? { page: named, how: "name" } : { page: null, how: "pick" }
}
