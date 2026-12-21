import { describe, expect, it } from "vitest"
import { chunks, cleanLeadEmail, parseCsv, readLeadCsv } from "./lead-import"

describe("lead CSV import", () => {
  it("parses quotes, escaped quotes, CRLF and a BOM", () => {
    expect(parseCsv('﻿email,name\r\n"alex@example.com","Alex ""Al"" Doe"\r\n\r\nsam@example.com,"Sam, Jr."\n'))
      .toEqual([["email", "name"], ["alex@example.com", 'Alex "Al" Doe'], ["sam@example.com", "Sam, Jr."]])
  })

  it("finds the email and name columns in any case and order", () => {
    expect(readLeadCsv("Name,EMAIL\nAlex,Alex@Example.com\nSam,sam@example.com")).toEqual({
      rows: [{ email: "alex@example.com", name: "Alex" }, { email: "sam@example.com", name: "Sam" }],
      invalid: 0,
      duplicates: 0,
    })
    expect(readLeadCsv("First Name;Last Name;E-mail Address\nAlex;Doe;alex@example.com").rows)
      .toEqual([{ email: "alex@example.com", name: "Alex Doe" }])
  })

  it("dedupes case-insensitively and counts invalid rows", () => {
    const result = readLeadCsv([
      "email,name",
      "alex@example.com,Alex",
      "ALEX@example.com,Alex again",
      "not-an-email,Nobody",
      ",Empty",
      "  sam@example.com  ,Sam",
    ].join("\n"))
    expect(result).toEqual({
      rows: [{ email: "alex@example.com", name: "Alex" }, { email: "sam@example.com", name: "Sam" }],
      invalid: 2,
      duplicates: 1,
    })
  })

  it("explains a file without an email column or without rows", () => {
    expect(readLeadCsv("name,phone\nAlex,123").error).toMatch(/No email column/)
    expect(readLeadCsv("").error).toBe("The file is empty.")
  })

  it("validates emails like the database", () => {
    expect(cleanLeadEmail(" Alex@Example.COM ")).toBe("alex@example.com")
    for (const bad of ["alex", "alex@example", "a b@example.com", `${"a".repeat(250)}@example.com`]) expect(cleanLeadEmail(bad)).toBeNull()
  })

  it("splits rows into batches", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})
