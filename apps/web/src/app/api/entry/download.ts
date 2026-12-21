import { resolve4 } from "node:dns/promises"
import { get } from "node:https"

export class TransientError extends Error {}

const transientCodes = new Set(["ETIMEOUT", "EAI_AGAIN", "ECONNRESET", "ETIMEDOUT", "EPIPE"])
const transientStatuses = new Set([408, 500, 502, 503, 504, 429])

async function lookup(hostname: string, signal: AbortSignal): Promise<string[]> {
  if (signal.aborted) throw new TransientError()
  let onAbort = () => {}
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new TransientError())
    signal.addEventListener("abort", onAbort, { once: true })
  })
  try {
    return await Promise.race([resolve4(hostname), aborted])
  } catch (error) {
    if (error instanceof TransientError) throw error
    const code = (error as NodeJS.ErrnoException)?.code
    throw code && transientCodes.has(code) ? new TransientError() : Error()
  } finally {
    signal.removeEventListener("abort", onAbort)
  }
}

async function request(
  source: string,
  types: string[],
  signal: AbortSignal,
  origin: string | undefined,
  attempt: AbortSignal,
  redirects = 0,
): Promise<{ url: URL; bytes: Buffer; mime: string }> {
  const url = new URL(source)
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes(".") ||
    redirects > 3 ||
    signal.aborted ||
    (origin !== undefined && url.origin !== origin)
  )
    throw Error()
  const addresses = await lookup(url.hostname, attempt)
  const ip = addresses.find(
    (address) =>
      !/^(0|10|127|169\.254|192\.(0|168|88)|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|198\.(18|19|51)|203\.0|22[4-9]|23\d|24\d|25[0-5])\./.test(
        address,
      ),
  )
  if (!ip) throw Error()
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = () => {
      attempt.removeEventListener("abort", onAbort)
      settled = true
    }
    const fail = (err: Error = Error()) => {
      if (settled) return
      finish()
      reject(err)
    }
    const onAbort = () => {
      fail(new TransientError())
      req?.destroy()
    }
    if (attempt.aborted) return fail(signal.aborted ? Error() : new TransientError())
    attempt.addEventListener("abort", onAbort, { once: true })
    const classify = (err?: NodeJS.ErrnoException) =>
      attempt.aborted
        ? signal.aborted
          ? Error()
          : new TransientError()
        : err?.code && transientCodes.has(err.code)
          ? new TransientError()
          : Error()
    const req = get(
      url,
      {
        hostname: ip,
        servername: url.hostname,
        headers: { Host: url.hostname, Accept: types.join(", ") },
        agent: false,
        signal: attempt,
      },
      (res) => {
        if (attempt.aborted || signal.aborted) {
          res.destroy()
          return fail(new TransientError())
        }
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy()
          let next: URL
          try {
            next = new URL(res.headers.location, url)
          } catch {
            return fail(Error())
          }
          request(next.href, types, signal, origin, attempt, redirects + 1).then((r) => {
            if (settled) return
            finish()
            resolve(r)
          }, fail)
          return
        }
        const mime = (res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase()
        if (status !== 200) {
          res.destroy()
          return fail(transientStatuses.has(status) ? new TransientError() : Error())
        }
        if (!types.some((t) => t.toLowerCase() === mime)) {
          res.destroy()
          return fail()
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on("data", (chunk: Buffer) => {
          if (settled) return
          size += chunk.length
          if (size > 1_500_000) {
            fail()
            res.destroy()
            return
          }
          chunks.push(chunk)
        })
        res.on("aborted", () => fail(new TransientError()))
        res.on("error", (err) => fail(classify(err)))
        res.on("end", () => {
          if (settled) return
          if (attempt.aborted || signal.aborted) return fail(new TransientError())
          finish()
          resolve({ url, bytes: Buffer.concat(chunks), mime })
        })
      },
    )
    req.on("error", (err) => fail(classify(err)))
  })
}

export async function download(
  source: string,
  types: string[],
  signal: AbortSignal,
  origin?: string,
): Promise<{ url: URL; bytes: Buffer; mime: string }> {
  for (let n = 0; ; n++) {
    try {
      return await request(
        source,
        types,
        signal,
        origin,
        AbortSignal.any([signal, AbortSignal.timeout(4800)]),
      )
    } catch (error) {
      if (signal.aborted) throw Error()
      if (!(error instanceof TransientError) || n >= 1) throw error
    }
  }
}
