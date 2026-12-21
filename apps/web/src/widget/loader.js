/*! Revenues Rocket chat */
(() => {
  'use strict'
  const script = document.currentScript
  const key = script?.dataset.rrWidget
  if (!key || !Element.prototype.attachShadow) return

  const origin = new URL(script.src, location.href).origin
  const api = origin + '/api/widget?key=' + encodeURIComponent(key)
  const dev = script.dataset.rrDev === '1'
  const lang = /^vi(?:-|$)/i.test(document.documentElement.lang) ? 'vi' : 'en'
  const [fallbackName, openLabel, dismissLabel] = lang === 'vi'
    ? ['Trợ lý', 'Mở chat', 'Tắt lời chào']
    : ['Assistant', 'Open chat', 'Dismiss greeting']

  const memory = new Map()
  const storage = {
    get(name) {
      try {
        return memory.get(name) ?? localStorage.getItem(name)
      } catch {
        return null
      }
    },
    set(name, value) {
      try {
        localStorage.setItem(name, value)
        memory.delete(name)
      } catch {
        memory.set(name, value)
      }
    },
  }
  const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

  function safeUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return null
    try {
      const url = new URL(value, location.href)
      if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url.href
    } catch {}
    return null
  }

  const prefix = 'rr-widget:' + key + ':'
  const sessionKey = prefix + 'visitorToken'
  const greetingKey = prefix + 'greetingUntil'
  const dismissedKey = prefix + 'greetingAt'
  let cooldown = 1800000
  function dismissed(now = Date.now()) {
    const until = Number(storage.get(greetingKey))
    // Old loaders stored just the deadline for a fixed 30 minutes.
    const at = Number(storage.get(dismissedKey)) || until - 1800000
    return at <= now && Math.min(until, at + cooldown) > now
  }
  let sessionRequest
  let visitorToken, sessionId

  function refreshSession() {
    return sessionRequest ||= exchangeSession().finally(() => { sessionRequest = null })
  }

  async function exchangeSession(retry = true) {
    const saved = storage.get(sessionKey) || ''
    const [token, previousId] = saved.split(' ')
    const data = await call('config', { language: lang, visitorToken: token })
    if ((storage.get(sessionKey) || '') !== saved) {
      return retry ? exchangeSession(false) : { ok: false, error: 'network' }
    }
    if (data.ok && typeof data.visitorToken === 'string') {
      visitorToken = data.visitorToken
      sessionId = (data.sessionResumed && previousId) || id()
      if (data.sessionResumed === false) {
        for (const name of ['transcript', 'conversation', 'log', 'failed']) storage.set(prefix + name, '')
      }
      storage.set(sessionKey, visitorToken + ' ' + sessionId)
    }
    return data
  }

  async function call(action, data) {
    try {
      const res = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The embedding page URL does not belong in the widget request headers.
        referrer: '',
        credentials: dev && origin === location.origin ? 'same-origin' : 'omit',
        // Only the initial configuration uses the startup recovery deadline.
        signal: !chat && action === 'config' ? window.AbortSignal?.timeout?.(12000) : undefined,
        body: JSON.stringify({ key, action, ...data }),
      })
      const body = await res.json().catch(() => ({}))
      return res.ok ? body : {
        ok: false,
        error: body.error || 'http_' + res.status,
        status: res.status,
        turnstileSiteKey: body.turnstileSiteKey,
      }
    } catch {
      return { ok: false, error: 'network' }
    }
  }

  if (document.querySelector('[data-rr-chat="' + CSS.escape(key) + '"]')) return
  const host = document.createElement('div')
  host.dataset.rrChat = key
  host.setAttribute('lang', lang)
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML =
    '<style>' +
    '.dock{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(max(16px,env(safe-area-inset-bottom)) + var(--rr-lift,0px));z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:12px;font:13px/1.5 "Be Vietnam Pro",Inter,system-ui,sans-serif;font-family:var(--rr-font,"Be Vietnam Pro",Inter,system-ui,sans-serif);color:#1c1f24;text-align:left;direction:ltr;pointer-events:none}' +
    ':host{all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483000!important;pointer-events:none!important}' +
    '.dock{-webkit-text-fill-color:currentColor}::selection{color:#fff;background:#1557b0}' +
    '.dock>*{pointer-events:auto}.dock.left{right:auto;left:max(16px,env(safe-area-inset-left));align-items:flex-start}.dock.open .launch{display:none}[hidden]{display:none!important}' +
    '.launch{display:flex;max-width:calc(100vw - 32px);align-items:center;gap:10px;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}' +
    '.label{padding:8px 14px;border-radius:999px;background:#fff;box-shadow:0 4px 14px rgba(0,0,0,.12);font-size:13px;overflow-wrap:anywhere}' +
    '.orb{display:flex;flex:none;align-items:center;justify-content:center;width:54px;height:54px;border-radius:50%;background:var(--rr-widget-accent,#0F3D3E);color:var(--rr-widget-ink,#fff);font-size:20px;box-shadow:0 6px 18px rgba(15,61,62,.35)}' +
    '.greeting{position:relative;box-sizing:border-box;width:250px;max-width:calc(100vw - 32px);min-height:48px;padding:12px 46px 12px 14px;border-radius:14px;background:#fff;box-shadow:0 8px 28px rgba(0,0,0,.14);font-size:13px;line-height:1.5;overflow-wrap:anywhere}' +
    '.dock.entering .launch,.greeting{animation:rr-appear 160ms ease-out both}' +
    '.greeting{--rr-enter-y:4px}@keyframes rr-appear{from{opacity:0;transform:translateY(var(--rr-enter-y,0px))}}' +
    '@media(prefers-reduced-motion:reduce){.dock.entering .launch,.greeting{animation:none}}' +
    '.greeting strong{display:block;margin-bottom:3px;font-weight:600}.greeting a{color:inherit;text-decoration:underline}' +
    '.greeting>div{max-height:calc(100dvh - 128px - var(--rr-lift,0px) - env(safe-area-inset-bottom));overflow:auto}' +
    '.dismiss{position:absolute;right:0;top:0;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:6px;background:transparent;color:#6b7280;font:16px/1 system-ui;cursor:pointer}' +
    '.dismiss span{transform:translate(2px,-6px)}' +
    'button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}' +
    '.dock{-webkit-text-fill-color:currentColor}::selection{color:#fff;background:#1557b0}' +
    '.dock>*{transition:opacity .2s,transform .2s}.dock.away:not(.open)>*{opacity:0;transform:translateY(24px);pointer-events:none!important}' +
    '</style>' +
    '<div class="dock" hidden><div class="greeting" hidden><div><strong></strong><span></span></div>' +
    '<button class="dismiss" type="button" aria-label="' + dismissLabel + '">' +
    '<span aria-hidden="true">×</span></button></div>' +
    '<button class="launch" type="button" aria-haspopup="dialog" aria-expanded="false">' +
    '<span class="label"></span><span class="orb" aria-hidden="true">✦</span></button></div>'
  document.documentElement.appendChild(host)

  const dock = root.querySelector('.dock')
  const launch = root.querySelector('.launch')
  const greeting = root.querySelector('.greeting')
  const greetingCopy = greeting.querySelector('span')
  const dismiss = root.querySelector('.dismiss')
  let config
  let chat
  let ask = ''
  let greetingDelay
  let greetingDuration

  const line = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : '')
  const duration = (value, fallback) =>
    Number.isFinite(value) ? Math.min(2147483647, Math.max(0, value)) : fallback

  // Settings › Look › Chat panel, checked again here: six-digit colours, supported Google Fonts.
  function panelFont(value) {
    return ['Lora', 'Inter', 'Roboto', 'Open Sans', 'Noto Sans'].includes(value?.font) ? value.font : ''
  }

  function panelStyle(value) {
    const color = (v) => /^#[0-9a-f]{6}$/i.test(v) ? v : ''
    const style = value && typeof value === 'object' ? value : {}
    return {
      '--rr-avatar-stroke': /^[1-4]$/.test(style.avatarStrokeWidth) ? style.avatarStrokeWidth + 'px solid ' + (color(style.avatarStrokeColor) || '#fff') : '',
      '--rr-panel-bg': color(style.background),
      '--rr-panel-border': color(style.border) && '1px solid ' + style.border,
      '--rr-panel-shadow': style.shadow === false ? 'none' : '',
      '--rr-font': panelFont(style) ? '"' + style.font + '","Be Vietnam Pro",Inter,system-ui,sans-serif' : '',
    }
  }

  // A font the website does not load comes from Google Fonts (with its Vietnamese glyphs).
  function loadFont(value) {
    const name = panelFont(value)
    if (!name || [...document.fonts].some((face) => face.family.replace(/["']/g, '') === name)) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=' + name.replace(/ /g, '+') + ':ital,wght@0,400;0,600;1,400&display=swap'
    document.head.appendChild(link)
  }

  function look(data) {
    const accent = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(data.accent || '') ? data.accent : '#0F3D3E'
    const hex = accent.length === 4 ? accent.slice(1).replace(/./g, (d) => d + d) : accent.slice(1)
    const channel = (i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }
    const lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
    return {
      name: line(data.name, 60) || fallbackName,
      agentName: line(data.agentName, 60),
      brand: line(data.brand, 60),
      greeting: line(data.greeting, 400),
      greetingRules: data.greetingRules,
      awayGreeting: line(data.awayGreeting, 400),
      avatarUrl: safeUrl(data.avatarUrl),
      accent,
      ink: lum >= 0.179 ? '#000' : '#fff',
      accentOnWhite: lum <= 0.183 ? accent : '#1c1f24',
      launcherLabel: data.launcherLabel === '' || data.launcherLabel === false ? '' : line(data.launcherLabel, 60) || openLabel,
      position: data.position === 'left' || data.position === 'bottom-left' ? 'left' : 'right',
      suggestedQuestions: Array.isArray(data.suggestedQuestions) ? data.suggestedQuestions.map((q) => line(q, 80)).filter(Boolean).slice(0, 8) : null,
      proactiveDelayMs: duration(data.proactiveDelayMs, 1500),
      proactiveDurationMs: duration(script.dataset.rrProactiveDurationMs?.trim() ? +script.dataset.rrProactiveDurationMs : data.proactiveDurationMs, 300000),
      offHours: data.offHours === true,
      handedOver: data.handedOver === true,
      chatLinks: Array.isArray(data.chatLinks) ? data.chatLinks : null,
      reactionsEnabled: data.reactionsEnabled === true,
      privacyUrl: safeUrl(data.privacyUrl),
      panel: panelStyle(data.panelStyle),
      streamUrl: data.streaming === true && (dev || data.streamUrl === '/api/widget/stream')
        ? '/api/widget/stream'
        : null,
    }
  }

  function loadAsset(path, context, limit) {
    return new Promise((resolve) => {
      const bundle = document.createElement('script')
      bundle.src = origin + path
      if (script.nonce) bundle.nonce = script.nonce
      bundle.rrWidget = context
      const finish = (loaded) => {
        clearTimeout(timeout)
        delete bundle.rrWidget
        bundle.remove()
        resolve(loaded)
      }
      const timeout = setTimeout(finish, limit)
      bundle.onload = () => finish(context.ready ?? context.chat)
      bundle.onerror = () => finish()
      document.head.appendChild(bundle)
    })
  }

  function loadChat() {
    return loadAsset('/dist/rr-widget-chat.js', {
      config,
      refreshPageGreeting: refreshGreeting,
      lang,
      key,
      root,
      dock,
      launch,
      storage,
      id,
      safeUrl,
      call,
      visitorToken: () => visitorToken,
      sessionId: () => sessionId,
      refreshSession,
      ask: () => [ask, ask = ''][0],
      nonce: script.nonce,
      resolve: (path) => new URL(path, origin).href,
    }, 5000)
  }

  function hideGreeting(restoreFocus = true) {
    clearTimeout(greetingDelay)
    clearTimeout(greetingDuration)
    greetingDuration = undefined
    const hadFocus = greeting.contains(root.activeElement)
    greeting.hidden = true
    if (restoreFocus && hadFocus) launch.focus({ preventScroll: true })
  }

  let opening = false
  async function open() {
    refreshGreeting?.()
    hideGreeting(false)
    dock.classList.remove('entering')
    if (chat) return chat.open()
    if (opening) return
    opening = true
    launch.setAttribute('aria-busy', 'true')
    try {
      chat = await loadChat()
      if (chat) chat.open()
      else {
        greetingCopy.textContent = lang === 'vi' ? 'Chưa mở được chat. Vui lòng thử lại.' : 'Chat could not open. Please try again.'
        greeting.hidden = false
      }
    } finally {
      opening = false
      launch.removeAttribute('aria-busy')
    }
  }

  launch.onclick = open

  // A link to #chat or #<assistant name> opens the chat; #chat?ask=… also fills the first question.
  // Sites often handle their own link clicks, so the click is caught before them.
  // The owner's links from Look, else #chat and #<assistant name>.
  function linked(hash) {
    const [tag, query] = hash.slice(1).split('?')
    const wanted = decodeURIComponent(tag).toLowerCase()
    const link = config && (config.chatLinks || [{ hash: 'chat' }, { hash: config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }])
      .find((entry) => entry.hash === wanted)
    if (!link) return
    ask = (new URLSearchParams(query).get('ask') || link.ask || '').slice(0, 1000)
    return true
  }
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href*="#"]')
    if (link?.host === location.host && link.pathname === location.pathname && linked(link.hash)) {
      event.preventDefault()
      void open(event)
    }
  }, true)
  addEventListener('hashchange', () => linked(location.hash) && open())
  // Only a visible proactive greeting has a duration timer. Opening chat
  // or closing a load error must not start or extend the cooldown.
  function dismissGreeting() {
    const now = Date.now()
    if (cooldown && greetingDuration !== undefined && !dismissed(now)) {
      storage.set(dismissedKey, String(now))
      storage.set(greetingKey, String(now + cooldown))
    }
    hideGreeting()
  }
  function syncGreeting() {
    if (greetingDuration !== undefined && dismissed()) hideGreeting()
  }
  dismiss.onclick = dismissGreeting
  addEventListener('storage', event => {
    if (event.key === greetingKey) syncGreeting()
  })
  addEventListener('pageshow', syncGreeting)
  // On a phone the button steps aside while the visitor scrolls down, so it never covers the page's
  // full-width buttons, and comes back as soon as they scroll up.
  const phone = matchMedia('(max-width: 640px)')
  let lastY = scrollY
  addEventListener('scroll', () => {
    requestAnimationFrame(clearBar)
    const y = scrollY
    if (Math.abs(y - lastY) < 8) return
    dock.classList.toggle('away', phone.matches && y > lastY && y > 0)
    lastY = y
  }, { passive: true })
  addEventListener('resize', () => requestAnimationFrame(clearBar))
  // A bar fixed to the bottom of a phone screen ("Get On Waitlist") keeps the button above it.
  // The bar may float a little above the edge, so look a few heights up.
  function clearBar() {
    let lift = 0
    // The whole stack at each point: a page loader drawn over the bar must not hide it.
    for (const gap of phone.matches ? [4, 20, 36] : []) {
      for (const el of document.elementsFromPoint(innerWidth / 2, innerHeight - gap)) {
        const position = getComputedStyle(el).position
        if (position !== 'fixed' && position !== 'sticky') continue
        const box = el.getBoundingClientRect()
        if (box.width >= innerWidth * .8 && box.bottom >= innerHeight - 48 && box.top > innerHeight / 2) lift = Math.max(lift, innerHeight - box.top)
      }
    }
    dock.style.setProperty('--rr-lift', lift + 'px')
  }
  launch.onanimationend = () => dock.classList.remove('entering')

  // The greeting bubble shows [text](https://…) and bare https addresses as links, like the chat does.
  function linkify(target, text) {
    const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s<>()[\]*]*[^\s<>()[\]*.,;:!?'"]/g
    const parts = []
    let last = 0
    let match
    while ((match = pattern.exec(text))) {
      const label = match[1] || match[0]
      const href = safeUrl(match[2] || match[0])
      const link = document.createElement('a')
      link.href = href
      link.target = '_blank'
      link.rel = 'noopener noreferrer nofollow'
      link.textContent = label
      parts.push(text.slice(last, match.index), href ? link : label)
      last = pattern.lastIndex
    }
    if (!parts.length) return target.textContent = text
    target.replaceChildren(...parts, text.slice(last))
  }

  async function prepareLook(data) {
    const avatar = typeof data?.avatarUrl === 'string' && data.avatarUrl
    const customLauncher = typeof data?.launcherIcon === 'string' && data.launcherIcon && data.launcherIcon !== '✦'
    if (!avatar && !customLauncher) return true
    return loadAsset('/widget-look.js', { config, data, launch }, 1500)
  }

  let refreshGreeting
  function pageGreetings() {
    const { greeting: fallback, greetingRules: rules } = config
    if ([0, 5, 15, 30, 60, 240, 1440].includes(rules?.rememberMinutes)) cooldown = rules.rememberMinutes * 60000
    const pages = Array.isArray(rules?.pages) ? rules.pages : []
    let previous
    refreshGreeting = () => {
      const path = (location.pathname || "/").replace(/\/$/, '').replace(/\/index\.html$/, '') || '/'
      if (previous === path) return
      previous = path
      let best
      for (const rule of pages) {
        if ((!best || rule.path.length > best.path.length) &&
          (rule.path === '/' || path === rule.path || path.startsWith(rule.path + '/'))) best = rule
      }
      config.greeting = best?.text || fallback
      linkify(greetingCopy, config.offHours && config.awayGreeting || config.greeting)
      chat?.refreshGreeting?.()
    }
    refreshGreeting()
    if (!pages.length) return
    addEventListener('pageshow', refreshGreeting)
    // Observe pushState/replaceState without patching the site's history.
    if (window.navigation) window.navigation.addEventListener('currententrychange', refreshGreeting)
    else {
      const timer = setInterval(() => host.isConnected ? refreshGreeting() : clearInterval(timer), 400)
    }
  }

  async function configure(data) {
    if (data?.ok === false) {
      host.remove()
      return
    }
    config = look(data || {})
    dock.classList.toggle('left', config.position === 'left')
    dock.style.setProperty('--rr-widget-accent', config.accent)
    dock.style.setProperty('--rr-widget-ink', config.ink)
    dock.style.setProperty('--rr-widget-accent-on-white', config.accentOnWhite)
    for (const [name, value] of Object.entries(config.panel)) dock.style.setProperty(name, value)
    loadFont(data?.panelStyle)
    const label = launch.querySelector('.label')
    label.textContent = config.launcherLabel
    label.hidden = !config.launcherLabel
    launch.setAttribute('aria-label', config.launcherLabel || openLabel)
    greeting.querySelector('strong').textContent = config.name
    pageGreetings()
    await prepareLook(data || {})
  }

  refreshSession().then(async (data) => {
    await configure(data)
    if (!host.isConnected) return
    dock.classList.add('entering')
    dock.hidden = false
    // Pages often place or reveal a bottom bar after load.
    for (const wait of [0, 1000, 3000, 6000]) setTimeout(clearBar, wait)

    if (script.dataset.rrOpen === '1' || linked(location.hash)) {
      void open()
    } else if (greetingCopy.textContent && config.proactiveDelayMs > 0 && config.proactiveDurationMs > 0) {
      greetingDelay = setTimeout(() => {
        refreshGreeting()
        if (dismissed() || !greetingCopy.textContent) return
        greeting.hidden = false
        greetingDuration = setTimeout(dismissGreeting, config.proactiveDurationMs)
      }, config.proactiveDelayMs)
    }
  })
})()
