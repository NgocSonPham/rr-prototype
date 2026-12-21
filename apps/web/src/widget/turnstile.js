// Load the challenge provider only when a server response requires it.
let turnstileScript

function loadTurnstile(nonce) {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (turnstileScript) return turnstileScript
  turnstileScript = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    if (nonce) script.nonce = nonce
    const finish = (error) => {
      clearTimeout(timeout)
      if (error) {
        script.remove()
        reject(error)
      } else {
        resolve(window.turnstile)
      }
    }
    const timeout = setTimeout(() => finish(new Error('Turnstile load timed out')), 10000)
    script.onload = () => finish(window.turnstile ? null : new Error('Turnstile unavailable'))
    script.onerror = () => finish(new Error('Turnstile failed to load'))
    document.head.appendChild(script)
  }).catch((error) => {
    turnstileScript = null
    throw error
  })
  return turnstileScript
}

export async function solveTurnstile(container, siteKey, nonce, signal) {
  const provider = await loadTurnstile(nonce)
  if (signal.aborted) return null
  return new Promise((resolve) => {
    let id
    let settled = false
    const finish = (token) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      if (id) provider.remove(id)
      resolve(token)
    }
    const cancel = () => finish(null)
    const timeout = setTimeout(cancel, 120000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      provider.ready(() => {
        if (settled) return
        if (signal.aborted || !container.isConnected) return cancel()
        try {
          id = provider.render(container, {
            sitekey: siteKey,
            action: 'rr_widget',
            size: 'flexible',
            'response-field': false,
            callback: finish,
            'error-callback': cancel,
            'expired-callback': cancel,
            'timeout-callback': cancel,
          })
          if (settled && id) provider.remove(id)
        } catch {
          cancel()
        }
      })
    } catch {
      cancel()
    }
  })
}
