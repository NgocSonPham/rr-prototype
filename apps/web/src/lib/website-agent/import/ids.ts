// Deterministic UUIDs for rows created by duplicate and import. A retried
// request with the same inputs produces the same identities, so a lost
// acknowledgement cannot create a second copy of the same Brain rows. The
// value is a fresh identity: it is derived from the request/bundle, never from
// the source row's id or content, and is unrelated to the original's lineage.

import { createHash } from "node:crypto"

/** A version-5-shaped UUID derived from the seed. */
export function deterministicId(seed: string): string {
  const digest = createHash("sha256").update(seed, "utf8").digest()
  const bytes = Buffer.from(digest.subarray(0, 16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x50 // version 5
  bytes[8] = (bytes[8]! & 0x3f) | 0x80 // RFC 4122 variant
  const hex = bytes.toString("hex")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}