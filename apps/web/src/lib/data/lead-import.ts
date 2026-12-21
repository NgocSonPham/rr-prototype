// Leads: CSV import and email rules, pure (no React, no Supabase) so they are
// unit-tested on their own (lead-import.test.ts). The database applies the same
// email rule in add_leads() and dedupes against the project's leads.

/** Same rule as add_leads(): something@something.tld, no spaces, at most 254 characters. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export const MAX_IMPORT_ROWS = 10_000
export const IMPORT_BATCH_SIZE = 500

export function cleanLeadEmail(value: string): string | null {
  const email = value.trim().toLowerCase()
  return email.length <= 254 && EMAIL.test(email) ? email : null
}

export type LeadInput = { email: string; name: string }

/** RFC 4180-ish: quoted fields, "" inside quotes, CRLF or LF, a leading BOM. */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  const source = text.replace(/^﻿/, "")
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++ }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"' && field === "") quoted = true
    else if (char === delimiter) { row.push(field); field = "" }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += char
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row) }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""))
}

const EMAIL_HEADERS = ["email", "e-mail", "email address", "e-mail address"]
const NAME_HEADERS = ["name", "full name", "fullname"]

export type LeadCsv = {
  /** Unique, valid rows, in file order. */
  rows: LeadInput[]
  /** Rows with a missing or malformed email. */
  invalid: number
  /** Rows whose email appeared earlier in the same file (any case). */
  duplicates: number
  error?: string
}

/**
 * Reads a CSV with a header row. The email column is required (email, e-mail
 * or email address, any case); name is optional (name or full name, or first
 * name + last name).
 */
export function readLeadCsv(text: string): LeadCsv {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? ""
  const delimiter = !firstLine.includes(",") && firstLine.includes(";") ? ";" : ","
  const [header, ...body] = parseCsv(text, delimiter)
  if (!header) return { rows: [], invalid: 0, duplicates: 0, error: "The file is empty." }
  const columns = header.map((cell) => cell.trim().toLowerCase())
  const emailAt = columns.findIndex((cell) => EMAIL_HEADERS.includes(cell))
  if (emailAt < 0) return { rows: [], invalid: 0, duplicates: 0, error: "No email column. Add a header row with an \"email\" column." }
  if (body.length > MAX_IMPORT_ROWS) {
    return { rows: [], invalid: 0, duplicates: 0, error: `The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Split it and import each part.` }
  }
  const nameAt = columns.findIndex((cell) => NAME_HEADERS.includes(cell))
  const firstAt = columns.indexOf("first name")
  const lastAt = columns.indexOf("last name")
  const seen = new Set<string>()
  const rows: LeadInput[] = []
  let invalid = 0
  let duplicates = 0
  for (const cells of body) {
    const email = cleanLeadEmail(cells[emailAt] ?? "")
    if (!email) { invalid++; continue }
    if (seen.has(email)) { duplicates++; continue }
    seen.add(email)
    const name = nameAt >= 0 ? cells[nameAt] ?? ""
      : [firstAt >= 0 ? cells[firstAt] : "", lastAt >= 0 ? cells[lastAt] : ""].map((part) => (part ?? "").trim()).filter(Boolean).join(" ")
    rows.push({ email, name: name.trim().slice(0, 120) })
  }
  return { rows, invalid, duplicates }
}

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
