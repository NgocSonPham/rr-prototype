// Server-sent events for one reply. The dev fixture (dev-host.mjs) serves the
// fake endpoint today; /api/widget/stream replaces it when B33 lands, with the
// poll API kept as the fallback.

/** One SSE frame → { event, data } or null when it carries no data. */
export function parseFrame(frame) {
  let event = 'message'
  const data = []
  for (const line of String(frame).split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue
    const at = line.indexOf(':')
    const field = at === -1 ? line : line.slice(0, at)
    let value = at === -1 ? '' : line.slice(at + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  if (!data.length) return null
  try {
    return { event, data: JSON.parse(data.join('\n')) }
  } catch {
    return null
  }
}

/** Wait before retry `attempt` (1-based): 0.5 s, 1 s, 2 s, 4 s, 8 s, with jitter. */
export function backoff(attempt) {
  const base = Math.min(8000, 500 * 2 ** Math.max(0, attempt - 1))
  return base + Math.round(Math.random() * 250)
}

const SEPARATOR = /\r?\n\r?\n/

/**
 * POST a message and read its reply as SSE deltas. Reconnects with backoff
 * while nothing has arrived; a connection that dies mid-reply is an error the
 * caller can retry, so half a sentence is never duplicated.
 */
export async function streamReply(options) {
  const { url, body, signal, onDelta, onReconnect, headers, retries = 2 } = options
  let attempt = 0
  for (;;) {
    attempt += 1
    let received = ''
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...headers },
        referrer: '',
        credentials: 'omit',
        signal,
        body: JSON.stringify(body),
      })
      if (!response.ok || !response.body) throw Object.assign(new Error('stream ' + response.status), { service: true })
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let cut
        while ((cut = SEPARATOR.exec(buffer))) {
          const frame = buffer.slice(0, cut.index)
          buffer = buffer.slice(cut.index + cut[0].length)
          const event = parseFrame(frame)
          if (!event) continue
          if (event.event === 'delta' && typeof event.data?.text === 'string') {
            received += event.data.text
            onDelta?.(event.data.text, received)
          } else if (event.event === 'done') {
            return {
              message: event.data?.message ?? null,
              text: received || event.data?.text || '',
              handedOver: event.data?.handedOver,
              ...(typeof event.data?.contactSent === 'boolean' && { contactSent: event.data.contactSent }),
              ...(event.data?.reactions && { reactions: event.data.reactions }),
            }
          } else if (event.event === 'error') {
            const catchUp = event.data?.error === 'reply_unavailable'
            throw Object.assign(new Error('stream error'), { service: true, catchUp, code: event.data?.error })
          }
        }
      }
      throw new Error('stream ended early')
    } catch (error) {
      if (signal?.aborted || received || error.catchUp || attempt > retries) throw error
      onReconnect?.(attempt)
      await new Promise((resolve) => setTimeout(resolve, backoff(attempt)))
    }
  }
}
