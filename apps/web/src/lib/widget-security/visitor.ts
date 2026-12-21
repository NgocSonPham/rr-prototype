import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { isUuid } from "../widget-core"

const LIFETIME_SECONDS = 24 * 60 * 60
const REFRESH_SECONDS = 60 * 60
const TOKEN_FORMAT = /^([A-Za-z0-9_-]{1,900})\.([A-Za-z0-9_-]{43})$/

type Visitor = { id: string; widgetId: string; origin: string; expiresAt: number }

function signature(secret: string, payload: string) {
  return createHmac("sha256", secret).update("rr:widget:visitor:v1\0").update(payload).digest("base64url")
}

/** Widget-scoped anonymous identity. A raw ID can never be exchanged for a token. */
export function readVisitorToken(token: unknown, widgetId: string, origin: string, secret: string, now = Date.now()): Visitor | null {
  if (typeof token !== "string") return null
  const parts = TOKEN_FORMAT.exec(token)
  if (!parts || !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(signature(secret, parts[1])))) return null

  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Partial<Visitor>
    const seconds = Math.floor(now / 1000)
    if (!isUuid(claims.id) || claims.widgetId !== widgetId || claims.origin !== origin) return null
    if (typeof claims.expiresAt !== "number" || !Number.isSafeInteger(claims.expiresAt)) return null
    if (claims.expiresAt <= seconds || claims.expiresAt > seconds + LIFETIME_SECONDS) return null
    return { id: claims.id, widgetId, origin, expiresAt: claims.expiresAt }
  } catch {
    return null
  }
}

/** Renew a valid session close to expiry. Otherwise return the same token. */
export function exchangeVisitorToken(token: unknown, widgetId: string, origin: string, secret: string, now = Date.now()) {
  const previous = readVisitorToken(token, widgetId, origin, secret, now)
  const seconds = Math.floor(now / 1000)
  if (previous && previous.expiresAt - seconds > REFRESH_SECONDS) {
    return { visitorToken: token as string, sessionResumed: true }
  }

  const claims: Visitor = {
    id: previous?.id ?? randomUUID(),
    widgetId,
    origin,
    expiresAt: seconds + LIFETIME_SECONDS,
  }
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url")
  return { visitorToken: payload + "." + signature(secret, payload), sessionResumed: previous !== null }
}
