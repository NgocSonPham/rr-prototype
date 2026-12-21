// Several independent widgets load the same rows on mount. Share only concurrent
// reads in this browser client. Never retain a response once the request settles.
export function shareReads(baseUrl: string, send: typeof fetch): typeof fetch {
  const pending = new Map<string, Promise<Response>>()
  const prefix = baseUrl.replace(/\/$/, "") + "/rest/v1/"
  return (input, init) => {
    if (typeof input !== "string" || !input.startsWith(prefix)) {
      pending.clear()
      return send(input, init)
    }
    const method = init?.method ?? "GET"
    const readRpc = method === "POST" && /^rpc\/(onboarding_state|list_projects)$/.test(input.slice(prefix.length))
    if (method !== "GET" && !readRpc) {
      pending.clear()
      return send(input, init)
    }
    if (init?.signal || init?.cache === "no-store" || (init?.body && typeof init.body !== "string"))
      return send(input, init)
    const key = JSON.stringify([method, input, Array.from(new Headers(init?.headers)), init?.body])
    let read = pending.get(key)
    if (!read) {
      read = send(input, init).finally(() => {
        if (pending.get(key) === read) pending.delete(key)
      })
      pending.set(key, read)
    }
    return read.then((response) => response.clone())
  }
}
