import { createWidgetReactions, storedMessageId } from "./reactions.js"
// The visitor's chat: every state in VisitorWidget.html (A–G).
// Runs inside the loader's shadow root, so the host page's CSS cannot reach it.

import { copy } from './i18n.js'
import { createComposerEmoji, isImeKey } from './composer-emoji.js'
import { escapeHtml, renderMarkdown } from './markdown.js'
import { backoff, streamReply } from './stream.js'
import { solveTurnstile } from './turnstile.js'
import { declinedEmail } from './contact.js'
import { normalizeWidgetPagePath } from './page-path.js'

const POLL_MS = 1500
const INBOX_POLL_MS = 4000
const POLL_LIMIT_MS = 90_000
const LOG_LIMIT = 40

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const now = () => new Date().toISOString()
const questionKey = (text) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

export function createChat(ctx) {
  const t = copy(ctx.lang)
  const cfg = ctx.config || {}
  // Embedded (the portal's practice chat): the panel fills its container and stays open.
  const embedded = ctx.embedded === true
  const classic = !embedded
  const listening = new AbortController()
  const { signal } = listening
  const store = ctx.storage
  const ns = 'rr-widget:' + ctx.key + ':'
  // The loader keeps this cache binding when the server resumes a saved visitor.
  const sessionIsCurrent = () => Boolean(ctx.sessionId() && ctx.sessionId() === store.get(ns + 'visitorToken')?.split(' ')[1])

  const readJson = (name, fallback) => {
    try {
      const value = JSON.parse(store.get(name) || '')
      return Array.isArray(value) ? value : fallback
    } catch {
      return fallback
    }
  }
  function readTranscript() {
    if (!sessionIsCurrent()) return null
    const saved = store.get(ns + 'transcript')
    if (saved) {
      try {
        const transcript = JSON.parse(saved)
        return transcript?.session === ctx.sessionId() &&
          Array.isArray(transcript.messages) && Array.isArray(transcript.failed) ? transcript : null
      } catch {
        return null
      }
    }
    return {
      conversation: store.get(ns + 'conversation') || null,
      messages: readJson(ns + 'log', []),
      failed: readJson(ns + 'failed', []),
    }
  }

  function readReceipts() {
    if (!sessionIsCurrent()) return []
    try {
      const saved = JSON.parse(store.get(ns + 'receipts') || 'null')
      return saved?.session === ctx.sessionId() && Array.isArray(saved.threads) ? saved.threads : []
    } catch {
      return []
    }
  }

  function rememberReceipt(conversation) {
    if (!conversation || !sessionIsCurrent()) return
    const threads = readReceipts().filter((id) => id !== conversation)
    threads.push(conversation)
    store.set(ns + 'receipts', JSON.stringify({ session: ctx.sessionId(), threads: threads.slice(-LOG_LIMIT) }))
  }

  const cursorOf = (messages) => [...messages].reverse().find(({ id, at }) => storedMessageId(id) && at)?.at ?? null
  // A full history window can start mid-thread. Never attach the notice
  // to a later message when the first row may already be outside that window.
  const firstVisitor = messages => messages.length >= LOG_LIMIT ? '' :
    messages.find(m => m.from === 'visitor' && storedMessageId(m.id))?.id
  const cached = readTranscript()
  let transcriptSession = ctx.sessionId()
  const cachedReceipt = cached?.contactSent === true || readReceipts().includes(cached?.conversation)
  if (cachedReceipt) rememberReceipt(cached.conversation)
  const state = {
    open: false,
    noticeAfter: cfg.greetingRules?.notice ? cached?.noticeAfter ?? firstVisitor(cached?.messages || []) : undefined,
    conversation: cached?.conversation || null,
    messages: cached?.messages || [],
    failed: cached?.failed || [],
    cursor: cursorOf(cached?.messages || []),
    response: null,
    sending: false,
    submitting: false,
    view: 'thread',
    offline: typeof navigator !== 'undefined' && navigator.onLine === false,
    handoff: cached?.handoff === true || cfg.handedOver === true,
    contactSent: cachedReceipt,
    contactChecked: cachedReceipt,
    replyTo: cached?.replyTo || null,
    replyError: false,
  }

  const persist = () => {
    if (!sessionIsCurrent() || transcriptSession !== ctx.sessionId()) return
    if (!state.conversation && readTranscript()?.conversation) return
    store.set(ns + 'transcript', JSON.stringify({
      session: transcriptSession,
      noticeAfter: state.noticeAfter,
      conversation: state.conversation,
      messages: state.messages.slice(-LOG_LIMIT),
      failed: state.failed,
      handoff: state.handoff,
      contactSent: state.contactSent,
      replyTo: state.replyTo,
    }))
  }
  const isFailed = (id) => state.failed.some((entry) => entry.id === id)

  // ── DOM ────────────────────────────────────────────────────────────────────
  const node = (tag, className) => {
    const element = document.createElement(tag)
    if (className) element.className = className
    return element
  }
  const titleId = 'rr-chat-title-' + ctx.key
  const historyId = titleId + '-history'
  const panelId = titleId + '-panel'
  const emojiId = titleId + '-emoji'
  const controlIcon = (paths) => '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" ' +
    'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="' + paths + '"></path></svg>'
  const expandIcon = controlIcon('M12 4h4v4m0-4-4 4M8 16H4v-4m0 4 4-4')
  const collapseIcon = controlIcon('M16 8h-4V4m0 4 4-4M4 12h4v4m0-4-4 4')
  const labelButton = (button, label) => {
    button.setAttribute('aria-label', label)
    button.title = label
  }

  const plusIcon = controlIcon('M4 10h12M10 4v12')
  const classicHeader =
    '<button type="button" class="historyToggle" aria-controls="' + escapeHtml(historyId) + '" aria-expanded="false">' +
      controlIcon('M12.5 4l-6 6 6 6') + '<span>' + escapeHtml(t.conversations) + '</span></button>' +
    '<span class="avatar" aria-hidden="true"></span>' +
    '<button type="button" class="name" id="' + escapeHtml(titleId) + '" aria-expanded="false" aria-controls="' +
      escapeHtml(titleId) + '-detail"></button>' +
    '<button type="button" class="newThread">' + plusIcon + '</button>'
  const emptyHistory =
    '<div class="emptyHistory" hidden>' +
    '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M15 30H9l-4 4V15a5 5 0 0 1 5-5h15a5 5 0 0 1 5 5v1"/>' +
      '<path fill="white" d="M19 17h15a5 5 0 0 1 5 5v15l-6-4H19a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5Z"/>' +
      '<path stroke-width="2.8" d="M21 25h.1m5.4 0h.1m5.4 0h.1"/></svg>' +
    '<h3 role="status">' + escapeHtml(t.noChats) + '</h3><p></p>' +
    '<button type="button" class="startChat">' + plusIcon + escapeHtml(t.startChat) + '</button></div>'

  const panel = node('section', 'panel')
  if (classic) panel.classList.add('classic')
  panel.hidden = embedded
  if (classic) {
    panel.inert = true
    panel.id = panelId
    ctx.launch.setAttribute('aria-controls', panelId)
  }
  panel.setAttribute('role', 'dialog')
  if (classic) panel.setAttribute('aria-modal', 'true')
  panel.setAttribute('aria-labelledby', titleId)
  panel.innerHTML =
    '<header class="head">' +
    (classic ? classicHeader :
    '<span class="avatar" aria-hidden="true"></span>' +
    '<span class="who"><span class="name" id="' + escapeHtml(titleId) + '"></span>' +
    '<span class="state"><i class="dot" aria-hidden="true"></i><span class="stateText" role="status"></span></span></span>') +
    (classic ? '<button type="button" class="expand"></button>' : '') +
    '<button type="button" class="min"><span class="srOnly">' + escapeHtml(t.close) +
    '</span>' + (classic ? controlIcon('M4 8l6 6 6-6') : '<span aria-hidden="true">⌄</span>') + '</button>' +
    '</header>' +
    (classic ? '<div class="detail" id="' + escapeHtml(titleId) + '-detail" hidden><strong></strong> · ' +
      '<span class="stateText" role="status"></span></div>' : '') +
    (classic ? '' : '<div class="threadNav"><button type="button" class="threadNavButton historyToggle" aria-controls="' +
      escapeHtml(historyId) + '" aria-expanded="false">' + escapeHtml(t.history) +
      '</button><button type="button" class="threadNavButton newThread">' + escapeHtml(t.newConversation) + '</button></div>') +
    '<section id="' + escapeHtml(historyId) + '" class="historyPane" aria-label="' +
    escapeHtml(t.history) + '" hidden>' +
    '<p class="historyStatus" role="status"></p>' +
    '<button type="button" class="link historyRetry" hidden>' + escapeHtml(t.retryNow) + '</button>' +
    (classic ? emptyHistory : '') +
    '<ul class="historyList"></ul>' +
    '</section>' +
    '<div class="banner" role="status" hidden><span class="bannerText"></span>' +
    '<button type="button" class="link retryNow">' + escapeHtml(t.retryNow) + '</button></div>' +
    '<div class="body" tabindex="0" role="region" aria-label="' + escapeHtml(t.messages) + '">' +
    '<div class="log" role="log" aria-live="polite" aria-relevant="additions text" aria-label="' +
    escapeHtml(t.messages) + '"></div><div class="chips" hidden></div></div>' +
    '<div class="bottom"><button class="jump" type="button" inert>' +
      controlIcon('M10 3v14m-6-6 6 6 6-6') + '</button>' +
    '<div class="challenge" hidden>' +
    '<p role="status">' + escapeHtml(t.verify) + '</p><div class="challengeFrame"></div>' +
    '<button type="button" class="link cancelChallenge">' + escapeHtml(t.cancel) + '</button></div>' +
    '<form class="composer" novalidate>' +
    (classic
      ? '<textarea class="input" rows="1" autocomplete="off" maxlength="1000" aria-label="' +
        escapeHtml(t.inputLabel) + '"></textarea><div class="emojiTools">' +
        '<button class="emojiToggle" type="button" aria-expanded="false" aria-controls="' + escapeHtml(emojiId) +
        '" aria-label="' + escapeHtml(t.emoji) + '">' +
        controlIcon('M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM7 8h.01m5.99 0h.01M6.5 11.5a4 4 0 0 0 7 0') +
        '</button><div class="emojiPicker" id="' + escapeHtml(emojiId) + '" role="group" aria-label="' + escapeHtml(t.emoji) +
        '" inert><div class="emojiFeedback" role="status"></div></div></div>'
      : '<input class="input" type="text" autocomplete="off" enterkeyhint="send" maxlength="1000" aria-label="' +
        escapeHtml(t.inputLabel) + '">') +
    '<button class="send" type="submit"><span class="srOnly">' + escapeHtml(t.send) +
    '</span><span aria-hidden="true">↑</span></button>' +
    '</form>' +
    '<div class="srOnly reactionStatus" role="status"></div>' +
    '<div class="foot"><span class="ai"></span>' +
    '<span class="privacyWrap" hidden> · <a class="privacy" target="_blank" rel="noopener noreferrer nofollow"></a></span>' +
    '</div></div>'

  const dock = ctx.dock
  // Cached loaders expose the computed theme in config but set only generic CSS properties.
  if (!embedded && !dock.style.getPropertyValue('--rr-widget-accent')) {
    dock.style.setProperty('--rr-widget-accent', cfg.accent)
    dock.style.setProperty('--rr-widget-ink', cfg.ink)
    dock.style.setProperty('--rr-widget-accent-on-white', cfg.accentOnWhite)
  }
  const closeButton = node('button', 'close')
  closeButton.type = 'button'
  closeButton.innerHTML = '✕'
  closeButton.tabIndex = -1
  closeButton.setAttribute('aria-hidden', 'true')
  closeButton.hidden = true
  dock.insertBefore(panel, ctx.launch)
  // Pages with smooth-scroll libraries (Lenis, Locomotive…) take every wheel and touch move on the
  // page and scroll the page instead, so the messages could not be scrolled. Lenis skips a path that
  // carries data-lenis-prevent; for the others the panel keeps its scroll events to itself. Native
  // scrolling is untouched, and overscroll-behavior stops it from carrying on into the page.
  ctx.root.host.setAttribute('data-lenis-prevent', '')
  for (const type of ['wheel', 'touchmove']) panel.addEventListener(type, (event) => event.stopPropagation(), { passive: true })
  dock.insertBefore(closeButton, ctx.launch)

  const el = (selector) => panel.querySelector(selector)
  const log = el('.log')
  const body = el('.body')
  const chips = el('.chips')
  const banner = el('.banner')
  const retryConnection = el('.retryNow')
  const jump = el('.jump')
  const composer = el('.composer')
  const input = el('.input')
  const sendButton = el('.send')
  let sendPaused = false
  const avatar = el('.avatar')
  const nameEl = el('.name')
  const stateText = el('.stateText')
  const contactHost = node('div', 'contactHost')
  const historyPane = el('.historyPane')
  const historyList = el('.historyList')
  const historyStatus = el('.historyStatus')
  const historyRetry = el('.historyRetry')
  const historyToggle = el('.historyToggle')
  const expand = el('.expand')
  const min = el('.min')
  const newThreadButton = el('.newThread')
  const bottom = el('.bottom')
  const detail = el('.detail')
  const emptyHistoryView = el('.emptyHistory')
  const startChat = el('.startChat')
  const dates = new Intl.DateTimeFormat(ctx.lang, { dateStyle: 'medium', timeStyle: 'short' })
  const relativeTime = classic && Intl.RelativeTimeFormat && new Intl.RelativeTimeFormat(ctx.lang, { numeric: 'auto', style: 'short' })
  let threadVersion = 0
  let deliveryVersion = 0
  let historyVersion = 0
  let openingRow
  let replyController
  let retryHistory
  let hasOpened = false
  let checkingSession = false
  let sessionCheck
  let readingPosition = null
  let composing = false
  const emoji = classic ? createComposerEmoji(ctx, el('.emojiTools'), input, t, () => composing, updateSendState) : null
  const reactions = createWidgetReactions({
    root: ctx.root, copy: t, node, status: el('.reactionStatus'), enabled: cfg.reactionsEnabled === true,
    closeOnSuccess: classic,
    send: (messageId, reaction) => post('reaction', {
      conversation: state.conversation,
      messageId,
      operation: reaction ? 'set' : 'remove',
      ...(reaction && { reaction }),
    }),
    render: () => render(),
  })
  function labelExpand() {
    const expanded = panel.classList.contains('expanded')
    expand.innerHTML = expanded ? collapseIcon : expandIcon
    labelButton(expand, expanded ? t.collapseChat : t.expandChat)
  }

  labelButton(jump, t.jumpToLatest)
  if (expand) labelExpand()

  // The assistant's initial, as in the app (lib/agent-avatar.ts agentInitial), not the project's.
  const letter = (Array.from(String(cfg.agentName || cfg.name || t.name).trim())[0] || 'A').toUpperCase()
  if (cfg.avatarUrl) {
    const image = document.createElement('img')
    image.src = cfg.avatarUrl
    image.alt = ''
    image.addEventListener('error', () => { avatar.textContent = letter }, { once: true })
    avatar.appendChild(image)
  } else {
    avatar.textContent = letter
  }
  nameEl.textContent = cfg.name || t.name
  if (classic) {
    labelButton(historyToggle, t.history)
    labelButton(newThreadButton, t.newConversation)
    labelButton(min, t.close)
    nameEl.title = nameEl.textContent
    detail.querySelector('strong').textContent = nameEl.textContent
    emptyHistoryView.querySelector('p').textContent = t.emptyHint(nameEl.textContent)
    nameEl.addEventListener('click', () => showDetail(detail.hidden))
    startChat.addEventListener('click', startThread)
  }
  el('.ai').textContent = t.footer(cfg.agentName || nameEl.textContent)
  input.placeholder = t.input

  // A presentation-only annotation on the first acknowledged visitor row.
  const rules = cfg.greetingRules
  let notice
  if (rules?.notice) {
    notice = node('div', 'aiNotice')
    notice.setAttribute('role', 'note')
    notice.textContent = rules.notice
    const url = rules.privacyUrl
    const href = /^(https:\/\/|\/(?!\/))/.test(url) && !/[\s\\]/.test(url) && ctx.safeUrl(url)
    if (href) {
      const link = node('a', 'noticeLink')
      link.href = href
      link.target = '_blank'
      link.rel = 'noopener noreferrer nofollow'
      link.textContent = t.privacy
      notice.append(' · ', link)
    }
  }
  const privacy = el('.privacy')
  const privacyUrl = ctx.safeUrl(cfg.privacyUrl)
  if (privacyUrl) {
    privacy.href = privacyUrl
    privacy.textContent = t.privacy
    el('.privacyWrap').hidden = false
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  const logNodes = new Map()
  const sourceHtml = (sources) =>
    '<div class="sources">' +
    escapeHtml(t.sources) +
    ' ' +
    sources
      .map((source) => {
        const href = ctx.safeUrl(source?.url)
        const label = escapeHtml(source?.title || source?.url || '')
        return href
          ? '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer nofollow">' + label + '</a>'
          : label
      })
      .join(' · ') +
    '</div>'

  const typingHtml =
    '<div class="typing" role="status" aria-label="' + escapeHtml(t.typing) + '"><i></i><i></i><i></i></div>'

  // "Email saved" shows for a few seconds after the visitor saves it, then the form leaves the chat.
  const RECEIPT_MS = 3000
  let receiptFor = null
  let receiptTimer
  const showContact = () => Boolean(state.conversation && (state.contactSent ? receiptFor === state.conversation :
    (state.contactChecked && (cfg.offHours || (!cfg.streamUrl && (cfg.handedOver || state.handoff)) ||
      state.messages.at(-1)?.offerEmail) &&
      !state.messages.slice(-12).some(({ from, text }) => from === 'visitor' && declinedEmail(text)))))

  function applyContactReceipt(result) {
    if (result.contactSent === true && !state.contactSent) rememberReceipt(state.conversation)
    // A response begun before a successful save can arrive later.
    if (result.contactSent === true || readReceipts().includes(state.conversation)) state.contactSent = true
    state.contactChecked = state.contactSent || result.contactSent === false
  }

  // The form speaks the language of the reply that offered it, else the page's.
  const formCopy = () => copy([...state.messages].reverse().find(({ offerEmail }) => offerEmail)?.lang || ctx.lang)

  const renderContact = () => {
    const t = formCopy()
    if (state.contactSent) {
      if (contactHost.querySelector('.contactSent')) return
      const moveFocus = contactHost.contains(ctx.root.activeElement)
      const sent = node('p', 'contactSent')
      sent.setAttribute('role', 'status')
      sent.textContent = t.formSent
      contactHost.replaceChildren(sent)
      if (moveFocus) {
        sent.tabIndex = -1
        sent.focus({ preventScroll: true })
      }
      return
    }
    if (contactHost.firstElementChild) return
    const form = node('form', 'contact')
    form.noValidate = true
    const errorId = titleId + '-contact-error'
    form.innerHTML =
      '<div class="contactTitle">' + escapeHtml(t.formTitle) +
      (privacyUrl ? ' · <a href="' + escapeHtml(privacyUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(t.privacy) + '</a>' : '') +
      '</div>' +
      '<label class="field"><span class="srOnly">' + escapeHtml(t.formName) + '</span>' +
      '<input name="name" type="text" autocomplete="name" maxlength="120" placeholder="' + escapeHtml(t.formName) + '"></label>' +
      '<label class="field"><span class="srOnly">' + escapeHtml(t.formContact) + '</span>' +
      '<input name="email" type="email" autocomplete="email" required maxlength="254" aria-describedby="' + errorId + '" placeholder="' +
      escapeHtml(t.formContact) + '"></label>' +
      '<p class="contactError" role="alert" id="' + errorId + '" hidden></p>' +
      '<button class="contactSend" type="submit">' + escapeHtml(t.send) + '</button>'
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      void submitContact(form)
    })
    contactHost.appendChild(form)
  }

  async function submitContact(form) {
    const t = formCopy()
    const version = threadVersion
    const emailInput = form.elements.namedItem('email')
    const button = form.querySelector('.contactSend')
    const error = form.querySelector('.contactError')
    if (!state.conversation || button.getAttribute('aria-disabled') === 'true') return
    const conversation = state.conversation
    const session = ctx.sessionId()
    const email = emailInput.value.trim()
    const showError = (text, invalid = false) => {
      const follow = atEnd()
      error.hidden = !text
      error.textContent = text
      if (invalid) {
        emailInput.setAttribute('aria-invalid', 'true')
        emailInput.focus({ preventScroll: true })
      } else emailInput.removeAttribute('aria-invalid')
      if (follow) scrollToEnd()
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
      showError(t.formInvalid, true)
      return
    }
    showError('')
    button.setAttribute('aria-disabled', 'true')
    form.setAttribute('aria-busy', 'true')
    try {
      const res = await postWithVerification('contact', {
        conversation,
        name: form.elements.namedItem('name').value.trim(),
        email,
      })
      if (res.ok && session === ctx.sessionId()) {
        rememberReceipt(conversation)
        if (conversation === state.conversation && sessionIsCurrent()) {
          applyContactReceipt({ contactSent: true })
          receiptFor = conversation
          clearTimeout(receiptTimer)
          receiptTimer = setTimeout(() => {
            const hadFocus = contactHost.contains(ctx.root.activeElement)
            receiptFor = null
            render()
            if (hadFocus) input.focus({ preventScroll: true })
          }, RECEIPT_MS)
          persist()
          render()
        }
      } else if (version === threadVersion) {
        showError(res.error === 'email_required' ? t.formInvalid : t.formError, res.error === 'email_required')
      }
    } finally {
      button.removeAttribute('aria-disabled')
      form.removeAttribute('aria-busy')
    }
  }

  const renderLog = () => {
    const messages = state.response ? [...state.messages, state.response] : state.messages
    const ids = new Set(messages.map(({ id }) => id))
    for (const [id, entry] of logNodes) {
      if (!ids.has(id)) {
        entry.el.remove()
        logNodes.delete(id)
      }
    }
    let next = log.firstElementChild
    for (const message of messages) {
      let entry = logNodes.get(message.id)
      if (!entry) {
        const side = message.from === 'visitor' ? 'me' : 'them'
        entry = { el: node('div', 'row ' + side), bubble: node('div', 'bubble ' + side) }
        entry.el.dataset.id = message.id
        entry.el.appendChild(entry.bubble)
        logNodes.set(message.id, entry)
      }
      if (notice && message.id === state.noticeAfter && notice.parentNode !== entry.el) entry.el.appendChild(notice)
      const pending = message === state.response && !message.text
      if (entry.text !== message.text || entry.sources !== message.sources || entry.pending !== pending) {
        const sources = embedded && Array.isArray(message.sources) && message.sources.length ? sourceHtml(message.sources) : ''
        const html = pending ? typingHtml : renderMarkdown(message.text) + sources
        if (entry.html !== html) entry.bubble.innerHTML = html
        entry.html = html
        entry.text = message.text
        entry.sources = message.sources
        entry.pending = pending
      }
      entry.bubble.classList.toggle('streaming', message === state.response && !pending)
      reactions.update(entry, message, checkingSession || message === state.response || isFailed(message.id))
      if (isFailed(message.id)) {
        if (!entry.failed) {
          entry.failed = node('div', 'failed')
          entry.failed.innerHTML = escapeHtml(t.failed) + ' · <button type="button" class="link" data-retry="' +
            escapeHtml(message.id) + '">' + escapeHtml(t.resend) + '</button>'
          entry.el.appendChild(entry.failed)
        }
      } else if (entry.failed) {
        entry.failed.remove()
        entry.failed = null
      }
      if (entry.el === next) next = next.nextElementSibling
      else log.insertBefore(entry.el, next)
    }
    reactions.prune(ids)
    if (showContact()) {
      if (!contactHost.parentNode) log.appendChild(contactHost)
    } else {
      contactHost.remove()
    }
  }

  let lastChips = ''
  const renderChips = () => {
    const last = state.messages[state.messages.length - 1]
    const visitor = [...state.messages].reverse().find((message) => message.from === 'visitor')
    let suggestions = []
    if (!showContact() && !state.sending && !state.response && !state.replyTo) {
      if (!visitor) suggestions = cfg.suggestedQuestions || []
      else if (last.from !== 'visitor' && Array.isArray(last.suggestions)) {
        const sent = questionKey(visitor.text)
        suggestions = last.suggestions.filter((question) => typeof question === 'string' && questionKey(question) !== sent)
      }
    }
    const key = JSON.stringify(suggestions)
    if (key !== lastChips) {
      lastChips = key
      const hadFocus = chips.contains(ctx.root.activeElement)
      chips.textContent = ''
      for (const question of suggestions) {
        const chip = node('button', 'chip')
        chip.type = 'button'
        if (sendPaused) chip.disabled = true
        chip.textContent = question
        chip.addEventListener('click', () => {
          if (chips.contains(chip)) void send(question, true)
        })
        chips.appendChild(chip)
      }
      if (hadFocus && !suggestions.length) input.focus({ preventScroll: true })
    }
    chips.hidden = suggestions.length === 0
  }

  const greetingOnly = () => classic && !state.conversation && !state.response &&
    state.messages.length === 1 && state.messages[0].id === 'greeting'
  const atEnd = () => body.scrollHeight - body.clientHeight - body.scrollTop <= 8

  // The arrow floats outside the scroll layout. Keep its footprint clear of
  // links, reactions, chips and the contact form as they scroll past.
  const cornerOccupied = () => {
    const box = jump.getBoundingClientRect()
    if (box.top < body.getBoundingClientRect().top) return true
    for (const control of body.querySelectorAll('a, button, input, [tabindex]')) {
      const rect = control.getBoundingClientRect()
      if (rect.bottom > box.top - 4 && rect.top < box.bottom + 4 &&
          rect.right > box.left - 4 && rect.left < box.right + 4) return true
    }
    return false
  }

  const updateJump = () => {
    const hide = body.hidden || greetingOnly() || atEnd() || cornerOccupied()
    if (hide === jump.inert) return
    if (hide && ctx.root.activeElement === jump) body.focus({ preventScroll: true })
    jump.inert = hide
  }

  const scrollToEnd = () => {
    body.scrollTop = body.scrollHeight
    updateJump()
  }

  const render = (forceFollow = false) => {
    const follow = forceFollow || atEnd()
    // Keep the first retained row in place when the transcript reaches its limit.
    const first = logNodes.get(state.messages[0]?.id)?.el
    const anchor = !follow && first && first !== log.firstElementChild ? first : null
    const oldOffset = anchor?.offsetTop
    const oldTop = body.scrollTop
    banner.hidden = (!state.offline && !state.replyError) || state.view === 'history' || checkingSession
    el('.bannerText').textContent = state.offline ? t.offline : t.replyError
    // "Delivered" only once the team can reach the visitor; until then say what happens next.
    const status = state.handoff ? (state.contactSent ? t.delivered : showContact() ? t.awaitingEmail : t.personReplies)
      : cfg.offHours ? t.away : t.status
    if (stateText.textContent !== status) stateText.textContent = status
    panel.classList.toggle('tall', state.handoff && !cfg.offHours)
    panel.classList.toggle('handoff', state.handoff)
    if (classic) panel.classList.toggle('away', state.offline || Boolean(cfg.offHours))
    renderLog()
    renderChips()
    if (showContact()) renderContact()
    if (forceFollow && greetingOnly()) {
      body.scrollTop = 0
      updateJump()
    } else if (follow) scrollToEnd()
    else {
      if (anchor) body.scrollTop = oldTop + anchor.offsetTop - oldOffset
      updateJump()
    }
  }

  const setBusy = (busy) => {
    if (busy) state.response ||= { id: 'response-' + ctx.id().slice(0, 12), from: 'coco', text: '', at: now() }
    else state.response = null
    const awaitingFirstSend = !state.conversation && state.failed.length > 0
    const blocked = busy || state.submitting || awaitingFirstSend
    input.readOnly = blocked
    updateSendState()
    composer.classList.toggle('busy', busy)
    updateNavigation()
  }

  function updateSendState() {
    const blocked = sendPaused || input.readOnly || Boolean(state.replyTo)
    sendButton.disabled = blocked
  }

  // A practice draft can be saving. Keep the composer editable and leave
  // any reply already being streamed alone.
  function pauseSending(paused) {
    sendPaused = paused
    updateSendState()
    for (const chip of chips.children) chip.disabled = paused
  }

  // ── Conversation navigation ────────────────────────────────────────────────
  function showDetail(visible) {
    const follow = !body.hidden && atEnd() && !greetingOnly()
    detail.hidden = !visible
    nameEl.setAttribute('aria-expanded', String(visible))
    if (follow) scrollToEnd()
    else updateJump()
  }

  function updateNavigation() {
    historyToggle.disabled = checkingSession || (state.submitting && state.view === 'thread')
    newThreadButton.disabled = checkingSession || state.submitting
    if (classic) startChat.disabled = newThreadButton.disabled
  }

  function updateView() {
    const history = state.view === 'history'
    historyPane.hidden = !history && !checkingSession
    historyList.hidden = checkingSession
    body.hidden = history || checkingSession
    bottom.hidden = history || checkingSession
    if (bottom.hidden) emoji?.close()
    if (classic) {
      avatar.hidden = nameEl.hidden = history
      if (history && !detail.hidden) showDetail(false)
      labelButton(historyToggle, history ? t.current : t.history)
      historyToggle.setAttribute('aria-expanded', String(history))
    } else {
      historyToggle.textContent = history ? t.current : t.history
      historyToggle.setAttribute('aria-expanded', String(history))
    }
    updateNavigation()
  }

  function rememberReadingPosition() {
    if (classic && !body.hidden) readingPosition = atEnd() && !greetingOnly() ? null : body.scrollTop
  }

  function restoreReadingPosition() {
    if (embedded || body.hidden) return
    if (readingPosition === null && !greetingOnly()) scrollToEnd()
    else {
      body.scrollTop = readingPosition ?? 0
      updateJump()
    }
  }

  function switchView(view) {
    rememberReadingPosition()
    state.view = view
    updateView()
    render()
    restoreReadingPosition()
  }

  function replaceThread(conversation = null) {
    threadVersion += 1
    replyController?.abort()
    verification?.abort()
    state.conversation = conversation
    state.noticeAfter = undefined
    reactions.reset()
    readingPosition = null
    state.messages = []
    state.failed = []
    state.cursor = null
    state.sending = false
    state.submitting = false
    state.handoff = false
    state.contactSent = readReceipts().includes(conversation)
    state.contactChecked = state.contactSent
    state.replyTo = null
    state.replyError = false
    contactHost.replaceChildren()
    input.value = ''
    setBusy(false)
  }

  function historyMessage(text, retry) {
    if (classic) {
      emptyHistoryView.hidden = text !== t.historyEmpty
      // Keep loading announcements from pushing an existing list down.
      historyStatus.classList.toggle('srOnly', Boolean(historyList.childElementCount && !retry && !checkingSession))
    }
    historyStatus.textContent = classic && !emptyHistoryView.hidden ? '' : text
    historyRetry.hidden = !retry
    retryHistory = retry
  }

  function historyRow(id) {
    return [...historyList.querySelectorAll('.historyRow')].find((button) => button.dataset.thread === id)
  }

  function showOpeningRow(row) {
    openingRow?.removeAttribute('aria-busy')
    openingRow = row
    openingRow?.setAttribute('aria-busy', 'true')
  }

  function createHistoryRow(id) {
    const item = node('li')
    const button = node('button', 'historyRow')
    button.type = 'button'
    button.dataset.thread = id
    const details = node('span', 'historyDetails')
    const selected = node('span', 'historySelected')
    selected.textContent = t.selectedThread
    details.append(node('time'), selected)
    button.append(node('span', 'historyPreview'), details)
    button.addEventListener('click', () => {
      void openThread(id)
    })
    item.append(button)
    return item
  }

  function renderHistory(threads) {
    if (embedded) historyList.replaceChildren()
    const scroll = historyPane.scrollTop
    const existing = new Map([...historyList.children].map((item) => [item.firstElementChild.dataset.thread, item]))
    let next = historyList.firstElementChild
    for (const thread of threads) {
      const item = existing.get(thread.id) || createHistoryRow(thread.id)
      existing.delete(thread.id)
      const button = item.firstElementChild
      const selected = thread.id === state.conversation
      if (selected) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
      button.querySelector('.historySelected').hidden = !selected
      const preview = button.querySelector('.historyPreview')
      const title = thread.preview || t.untitledThread
      if (preview.textContent !== title) preview.textContent = title
      const time = button.querySelector('time')
      if (classic || time.getAttribute('datetime') !== thread.at) {
        const date = new Date(thread.at)
        if (Number.isFinite(date.getTime())) {
          time.dateTime = thread.at
          time.textContent = dates.format(date)
          if (relativeTime) {
            time.title = time.textContent
            const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))
            if (minutes < 60) time.textContent = relativeTime.format(-minutes, 'minute')
            else if (minutes < 1440) time.textContent = relativeTime.format(-Math.floor(minutes / 60), 'hour')
            else time.textContent = date.toLocaleDateString(ctx.lang)
          }
        } else {
          time.removeAttribute('datetime')
          time.textContent = ''
        }
      }
      if (item !== next) historyList.insertBefore(item, next)
      next = item.nextElementSibling
    }
    for (const item of existing.values()) item.remove()
    if (classic) historyPane.scrollTop = scroll
  }

  async function showHistory() {
    verification?.abort()
    if (state.view !== 'history') {
      switchView('history')
    }
    const request = ++historyVersion
    showOpeningRow()
    const retryFocused = ctx.root.activeElement === historyRetry
    if (retryFocused) historyToggle.focus({ preventScroll: true })
    historyMessage(t.historyLoading)
    const result = await post('history', {})
    if (request !== historyVersion || state.view !== 'history' || !state.open) return
    if (!result.ok) {
      if (result.error === 'session_replaced') return showHistory()
      historyMessage(t.historyError, showHistory)
      if (retryFocused && ctx.root.activeElement === historyToggle) historyRetry.focus({ preventScroll: true })
      return
    }
    const focused = ctx.root.activeElement
    const restoreFocus = focused === historyToggle || historyList.contains(focused)
    renderHistory(result.threads || [])
    historyMessage(historyList.childElementCount ? '' : t.historyEmpty)
    if (restoreFocus) {
      const target = historyRow(state.conversation) || historyToggle
      if (ctx.root.activeElement !== target) target.focus()
    }
  }

  function returnToThread() {
    historyVersion += 1
    showOpeningRow()
    switchView('thread')
    input.focus({ preventScroll: true })
    scheduleSync()
  }

  async function openThread(id) {
    if (checkingSession) return
    if (id === state.conversation) {
      returnToThread()
      return
    }
    if (openingRow?.dataset.thread === id) return
    const request = ++historyVersion
    const retryFocused = ctx.root.activeElement === historyRetry
    const row = classic ? historyRow(id) : null
    const retryAnchor = row || historyToggle
    if (retryFocused) retryAnchor.focus({ preventScroll: true })
    showOpeningRow(row)
    historyMessage(t.threadLoading)
    const result = await post('open_thread', { conversation: id })
    if (request !== historyVersion || state.view !== 'history' || !state.open) return
    showOpeningRow()
    if (!result.ok) {
      if (result.error === 'session_replaced') return showHistory()
      if (result.error === 'no_conversation') {
        historyMessage(t.threadUnavailable, showHistory)
      } else {
        historyMessage(t.threadError, () => openThread(id))
      }
      if (retryFocused && ctx.root.activeElement === retryAnchor) historyRetry.focus({ preventScroll: true })
      return
    }
    replaceThread(result.conversation)
    state.handoff = result.handedOver === true
    applyContactReceipt(result)
    merge(result.messages || [])
    reactions.snapshot(result.reactions, state.messages.map(({ id }) => id))
    welcome()
    persist()
    returnToThread()
    render(true)
  }

  function startThread() {
    if (classic && !detail.hidden) showDetail(false)
    ctx.refreshPageGreeting?.()
    replaceThread()
    returnToThread()
    welcome(true)
    render(true)
  }

  // ── API ────────────────────────────────────────────────────────────────────
  const sessionReplaced = { ok: false, error: 'session_replaced' }

  async function post(action, data) {
    const previous = transcriptSession
    const request = async () => {
      const session = ctx.sessionId()
      const result = await ctx.call(action, { ...data, visitorToken: ctx.visitorToken() })
      return session === ctx.sessionId() && sessionIsCurrent() ? result : sessionReplaced
    }
    if (action !== 'config' && sessionIsCurrent()) {
      const result = await request()
      if (result.error !== 'bad_visitor_token') return result
    }

    const session = await ctx.refreshSession()
    if (!session.ok) return session
    const current = ctx.sessionId()
    if (transcriptSession !== current) {
      const hadSession = Boolean(transcriptSession)
      transcriptSession = current
      if (hadSession) {
        replaceThread()
        renderHistory([])
        welcome()
        render(true)
      } else if (!state.sending && !state.conversation) {
        const restored = readTranscript()
        if (restored?.conversation) {
          state.conversation = restored.conversation
          state.noticeAfter = notice ? restored.noticeAfter ?? firstVisitor(restored.messages) : undefined
          state.messages = restored.messages
          state.cursor = cursorOf(restored.messages)
          state.failed = restored.failed
          state.handoff = restored.handoff === true
          applyContactReceipt(restored.contactSent === true ? restored : {})
          state.replyTo = restored.replyTo || null
        }
      }
    }
    reactions.capability(session.reactionsEnabled === true)
    if (previous && previous !== current) return sessionReplaced
    return action === 'config' ? session : request()
  }

  let verification
  const verificationPanel = el('.challenge')
  const cancelVerification = el('.cancelChallenge')
  cancelVerification.addEventListener('click', () => verification?.abort())

  async function postWithVerification(action, data) {
    const version = threadVersion
    let result = await post(action, data)
    if (version !== threadVersion) return result
    if (result.error !== 'challenge_required' || typeof result.turnstileSiteKey !== 'string' || !state.open || verification) {
      return result
    }

    verification = new AbortController()
    verificationPanel.hidden = false
    cancelVerification.focus({ preventScroll: true })
    try {
      const token = await solveTurnstile(el('.challengeFrame'), result.turnstileSiteKey, ctx.nonce, verification.signal)
      if (token && state.open && version === threadVersion) result = await post(action, { ...data, turnstileToken: token })
      return result
    } catch {
      return result
    } finally {
      verification = null
      verificationPanel.hidden = true
      if (state.open && state.view === 'thread' && version === threadVersion) input.focus({ preventScroll: true })
    }
  }

  function trim() {
    if (state.messages.length > LOG_LIMIT) state.messages = state.messages.slice(-LOG_LIMIT)
  }

  const rekey = (oldId, newId) => {
    if (oldId === newId) return
    const entry = logNodes.get(oldId)
    if (!entry) return
    logNodes.delete(oldId)
    if (logNodes.has(newId)) {
      entry.el.remove()
      return
    }
    entry.el.dataset.id = newId
    logNodes.set(newId, entry)
  }

  function merge(list, replacePending = false) {
    let added = false
    for (const message of list) {
      if (!message || typeof message.id !== 'string') continue
      const known = state.messages.find(({ id }) => id === message.id)
      if (known) {
        if (message.offerEmail === true) known.offerEmail = true
        if (message.lang === 'vi' || message.lang === 'en') known.lang = message.lang
        continue
      }
      if (replacePending && state.response && message.from !== 'visitor') {
        rekey(state.response.id, message.id)
        state.response = null
      }
      state.messages.push({
        id: message.id,
        from: message.from === 'visitor' || message.from === 'team' ? message.from : 'coco',
        text: String(message.text || ''),
        at: message.at || now(),
        sources: Array.isArray(message.sources) ? message.sources : undefined,
        suggestions: Array.isArray(message.suggestions) ? message.suggestions : undefined,
        offerEmail: message.offerEmail === true || undefined,
        lang: message.lang === 'vi' || message.lang === 'en' ? message.lang : undefined,
      })
      added = true
    }
    const last = list[list.length - 1]
    if (last?.at && (!state.cursor || last.at > state.cursor)) state.cursor = last.at
    if (added) {
      if (notice) state.noticeAfter ??= firstVisitor(state.messages)
      trim()
      persist()
    }
  }

  // Page greetings also apply to explicit new chats. Otherwise keep the first-visit rule.
  // The away message still shows, since it says the team is not around. The portal's practice chat always greets.
  const greetedKey = ns + 'greeted'
  function welcome(newThread = false) {
    const text = cfg.offHours ? cfg.awayGreeting || t.awayGreeting : cfg.greeting
    if (text && rules?.pages?.length && greetingOnly() && state.messages[0].text !== text) {
      state.messages[0].text = text
      persist()
    }
    if (!text || state.messages.length) return
    if (!embedded && !cfg.offHours && !(newThread && rules?.pages?.length) && store.get(greetedKey)) return
    state.messages.push({ id: 'greeting', from: 'coco', text, at: now() })
    persist()
  }

  function fail(message, offline) {
    if (!state.failed.some((entry) => entry.id === message.id)) {
      state.failed.push({ id: message.id, text: message.text })
    }
    persist()
    if (offline) markOffline()
  }

  // Sent with a chat's first message: the host page's referrer (no query), its UTM tags, language and time zone.
  function visitInfo() {
    const query = new URLSearchParams(location.search)
    let timeZone
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } catch {}
    return {
      referrer: document.referrer.split(/[?#]/)[0] || undefined,
      utmSource: query.get('utm_source') || undefined,
      utmMedium: query.get('utm_medium') || undefined,
      utmCampaign: query.get('utm_campaign') || undefined,
      language: navigator.language,
      timeZone,
    }
  }

  async function deliver(message, fromChip = false, recovered = false) {
    const version = threadVersion
    deliveryVersion += 1
    message.firstSendKey ||= ctx.id()
    state.sending = true
    state.submitting = true
    setBusy(false)
    persist()
    render(true)
    if (fromChip) logNodes.get(message.id)?.bubble.classList.add('fromChip')
    const localId = message.id
    try {
      const res = await postWithVerification('send', {
        conversation: state.conversation,
        text: message.text,
        firstSendKey: message.firstSendKey,
        page: state.conversation == null ? normalizeWidgetPagePath(location.pathname) : undefined,
        visit: state.conversation == null ? visitInfo() : undefined,
      })
      if (res.error === 'session_replaced' && version + 1 === threadVersion && !state.sending && !recovered) {
        state.messages.push(message)
        return await deliver(message, false, true)
      }
      if (version !== threadVersion) return
      if (!res.ok) throw new Error(res.error || 'send_failed')
      state.submitting = false
      if (res.conversation) state.conversation = res.conversation
      if (res.message && res.message.id) {
        // Poll can deliver the saved row before a retry gets its acknowledgment.
        if (localId !== res.message.id && state.messages.some(({ id }) => id === res.message.id)) {
          state.messages = state.messages.filter((entry) => entry !== message)
        }
        message.id = res.message.id
        message.at = res.message.at || message.at
        message.text = res.message.text || message.text
        delete message.firstSendKey
        rekey(localId, message.id)
      }
      if (notice) state.noticeAfter ??= message.id
      state.failed = state.failed.filter((entry) => entry.id !== localId && entry.id !== message.id)
      clearConnectionError()
      if (res.replyState === 'held') {
        state.handoff = true
        persist()
        render()
        // Fetch the team's pause note now instead of at the next inbox poll.
        setTimeout(() => void sync(), 0)
        return
      }
      state.handoff = false
      state.replyTo = message.id
      setBusy(res.replyState !== 'complete')
      persist()
      render()
      if (cfg.streamUrl) await stream(message.id, version)
      else await pollReply(version)
    } catch (error) {
      if (version !== threadVersion) return
      setBusy(false)
      fail(message, !navigator.onLine || String(error && error.message) === 'network')
    } finally {
      if (version === threadVersion) {
        state.sending = false
        state.submitting = false
        setBusy(false)
        render()
        scheduleSync()
      }
    }
  }

  async function send(text, fromChip = false) {
    const clean = String(text || '').trim()
    if (sendPaused || !clean || state.response || state.sending || state.replyTo || (!state.conversation && state.failed.length)) return
    const message = { id: 'local-' + ctx.id().slice(0, 12), from: 'visitor', text: clean.slice(0, 1000), at: now() }
    state.messages.push(message)
    store.set(greetedKey, '1')
    trim()
    await deliver(message, fromChip)
  }

  async function stream(messageId, version) {
    const response = state.response || { id: 'response-' + ctx.id().slice(0, 12), from: 'coco', text: '', at: now() }
    const controller = new AbortController()
    replyController = controller
    const revision = reactions.revision()
    const session = ctx.sessionId()
    try {
      const done = await (ctx.streamReply || streamReply)({
        url: ctx.resolve(cfg.streamUrl + '?key=' + encodeURIComponent(ctx.key)),
        body: {
          key: ctx.key,
          action: 'stream',
          visitorToken: ctx.visitorToken(),
          conversation: state.conversation,
          messageId,
        },
        signal: controller.signal,
        onDelta: (delta) => {
          if (version !== threadVersion) return
          response.text += delta
          render()
        },
      })
      if (version !== threadVersion) return
      if (session !== ctx.sessionId() || !sessionIsCurrent()) {
        void revalidateSession()
        return
      }
      if (typeof done.handedOver === 'boolean') state.handoff = done.handedOver
      applyContactReceipt(done)
      const message = done.message || {}
      response.text = String(message.text || response.text || done.text || '')
      response.sources = Array.isArray(message.sources) ? message.sources : undefined
      response.suggestions = Array.isArray(message.suggestions) ? message.suggestions : undefined
      response.offerEmail = message.offerEmail === true || undefined
      response.lang = message.lang === 'vi' || message.lang === 'en' ? message.lang : undefined
      if (message.id) {
        rekey(response.id, message.id)
        response.id = message.id
      }
      if (message.at) response.at = message.at
      if (response.text && !state.messages.some(({ id }) => id === response.id)) {
        state.messages.push(response)
      }
      state.replyTo = null
      reactions.snapshot(done.reactions, [messageId, response.id], revision)
      trim()
      persist()
    } catch (error) {
      if (version !== threadVersion) return
      setBusy(false)
      if (error.service) await pollReply(version)
      else markOffline()
    } finally {
      if (replyController === controller) replyController = null
    }
  }

  async function pollReply(version) {
    const started = Date.now()
    while (Date.now() - started < POLL_LIMIT_MS) {
      await delay(POLL_MS)
      if (!state.conversation || version !== threadVersion) return
      const poll = await postPoll()
      const { res } = poll
      if (version !== threadVersion) return
      if (!res.ok) {
        reportPollFailure(res)
        return
      }
      if (!applyPoll(poll)) return
    }
    reportPollFailure({ error: 'reply_unavailable' })
  }

  async function postPoll() {
    const ids = cfg.streamUrl ? state.messages.map(({ id }) => id).filter(storedMessageId) : []
    const revision = reactions.revision()
    // When a receipt read recovers, refresh offers on the visible transcript
    // without replaying the older history of a long thread.
    const first = !state.contactChecked && state.messages.find(({ id, at }) => storedMessageId(id) && Number.isFinite(Date.parse(at)))
    const after = first ? new Date(Date.parse(first.at) - 1).toISOString() : state.cursor
    const res = await post('poll', {
      conversation: state.conversation,
      after: after || undefined,
      ...(state.replyTo && { messageId: state.replyTo }),
      ...(ids.length && { reactionMessageIds: ids }),
    })
    return { res, ids, revision }
  }

  function applyPoll({ res, ids, revision }) {
    if (typeof res.handedOver === 'boolean') state.handoff = res.handedOver
    applyContactReceipt(res)
    const typing = !state.handoff && Boolean(res.typing)
    const messages = res.messages || []
    merge(messages, !typing && !state.replyTo)
    reactions.snapshot(res.reactions, [...ids, ...messages.map(({ id }) => id)], revision)
    if (!typing) state.replyTo = null
    setBusy(typing)
    persist()
    render()
    return typing
  }

  function reportPollFailure(res) {
    setBusy(false)
    if (res.error === 'network' || !navigator.onLine) markOffline()
    else {
      state.offline = false
      state.replyError = true
      render()
    }
  }

  // ── Connection ────────────────────────────────────────────────────────────
  let reconnectTimer = 0
  let reconnectAttempt = 0
  let inboxTimer = 0
  let syncing = false

  function scheduleSync() {
    clearTimeout(inboxTimer)
    if (state.open && !checkingSession && state.view === 'thread' && state.conversation && !state.offline && !state.replyError) {
      inboxTimer = setTimeout(() => void sync(), state.response ? POLL_MS : INBOX_POLL_MS)
    }
  }

  function markOffline() {
    state.offline = true
    render()
    if (reconnectTimer) return
    reconnectAttempt += 1
    reconnectTimer = setTimeout(() => void probe(), backoff(reconnectAttempt))
  }

  function clearConnectionError() {
    state.offline = false
    state.replyError = false
    reconnectAttempt = 0
    clearTimeout(reconnectTimer)
    reconnectTimer = 0
  }

  async function probe() {
    reconnectTimer = 0
    if (checkingSession) {
      await revalidateSession()
      return
    }
    const version = threadVersion
    const delivery = deliveryVersion
    const poll = state.conversation && !state.sending && state.view === 'thread' ? await postPoll() : null
    const res = poll?.res ?? await post('config', {})
    if (version !== threadVersion && res.error !== 'session_replaced') return
    if (delivery !== deliveryVersion) return
    if (res.ok || res.error === 'session_replaced') {
      const restoreFocus = ctx.root.activeElement === retryConnection
      clearConnectionError()
      if (!state.sending && poll) applyPoll(poll)
      else render()
      if (restoreFocus && state.open && state.view === 'thread') input.focus({ preventScroll: true })
      if (res.error === 'session_replaced' && state.open && state.view === 'history') void showHistory()
      scheduleSync()
      return
    }
    reportPollFailure(res)
  }

  function retry(id) {
    if (sendPaused || state.response || state.sending || !isFailed(id)) return
    const index = state.messages.findIndex((message) => message.id === id)
    if (index === -1) return
    const [message] = state.messages.splice(index, 1)
    state.messages.push(message)
    state.failed = state.failed.filter((entry) => entry.id !== id)
    const hadFocus = logNodes.get(id)?.el.contains(ctx.root.activeElement)
    void deliver(message)
    if (hadFocus) input.focus({ preventScroll: true })
  }

  // ── Open / close ──────────────────────────────────────────────────────────
  function focusables() {
    const selector = 'button:not([disabled]), [href], input:not([disabled]), textarea, iframe, [tabindex]:not([tabindex="-1"])'
    return Array.from(panel.querySelectorAll(selector)).filter((element) =>
      !element.closest('[inert]') && element.getClientRects().length > 0)
  }

  function showCurrentView(restoreFocus = true) {
    welcome()
    render(true)
    restoreReadingPosition()
    const target = state.view === 'history' ? historyToggle : input
    if (restoreFocus) {
      target.focus({ preventScroll: true })
    }
    if (state.view === 'history') void showHistory()
    else void sync()
  }

  async function revalidateSession() {
    if (sessionCheck) return
    checkingSession = true
    historyVersion += 1
    showOpeningRow()
    clearTimeout(inboxTimer)
    if (state.open) {
      min.focus({ preventScroll: true })
    }
    updateView()
    historyMessage(t.threadLoading)
    banner.hidden = true

    sessionCheck = post('config', {})
    const result = await sessionCheck
    sessionCheck = null
    if (!result.ok && result.error !== 'session_replaced') {
      historyMessage(t.threadError, revalidateSession)
      return
    }

    checkingSession = false
    state.offline = false
    reconnectAttempt = 0
    clearTimeout(reconnectTimer)
    reconnectTimer = 0
    historyMessage('')
    updateView()
    if (state.open) showCurrentView()
  }

  function open() {
    const asked = ctx.ask?.()
    if (asked) {
      input.value = asked
      updateSendState()
    }
    if (state.open) return input.focus({ preventScroll: true })
    // Commit the closed style before the lazy bundle's first open.
    if (classic && !hasOpened) panel.getBoundingClientRect()
    state.open = true
    if (classic) panel.inert = false
    ctx.launch.setAttribute('aria-expanded', 'true')
    dock.classList.add('open')
    const hasPreviousContent = state.view === 'history' || state.conversation ||
      state.messages.some(({ id }) => id !== 'greeting')
    const revalidate = checkingSession || (transcriptSession && !sessionIsCurrent()) ||
      (hasOpened && hasPreviousContent)
    hasOpened = true
    if (revalidate) void revalidateSession()
    panel.hidden = false
    closeButton.hidden = false
    if (revalidate) min.focus({ preventScroll: true })
    // The embedded practice chat opens on mount and must not take focus from the page.
    else showCurrentView(!embedded)
  }

  function close() {
    if (!state.open) return
    state.open = false
    emoji?.close()
    reactions.close()
    rememberReadingPosition()
    historyVersion += 1
    showOpeningRow()
    verification?.abort()
    clearTimeout(inboxTimer)
    ctx.launch.setAttribute('aria-expanded', 'false')
    dock.classList.remove('open')
    panel.hidden = embedded
    closeButton.hidden = true
    ctx.launch.focus({ preventScroll: true })
    if (classic) panel.inert = true
  }

  async function sync() {
    if (!state.open || checkingSession || state.view !== 'thread' || !state.conversation || state.offline || state.replyError) return
    if (state.sending || syncing) return
    const version = threadVersion
    const delivery = deliveryVersion
    syncing = true
    try {
      const poll = await postPoll()
      const { res } = poll
      if (version !== threadVersion || delivery !== deliveryVersion || state.sending) return
      if (!res || !res.ok) {
        reportPollFailure(res)
        return
      }
      applyPoll(poll)
    } finally {
      syncing = false
      scheduleSync()
    }
  }

  // ── Events ────────────────────────────────────────────────────────────────
  composer.addEventListener('submit', (event) => {
    event.preventDefault()
    if (sendPaused || composing || input.readOnly || state.response || state.sending || state.replyTo || !input.value.trim()) return
    const text = input.value
    input.value = ''
    void send(text)
  })

  if (classic) {
    const touchKeyboard = window.matchMedia('(pointer: coarse)')
    const hint = () => { input.enterKeyHint = touchKeyboard.matches ? 'enter' : 'send' }
    touchKeyboard.addEventListener('change', hint, { signal })
    hint()
    input.addEventListener('compositionstart', () => { composing = true })
    input.addEventListener('compositionend', () => { composing = false })
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || touchKeyboard.matches || composing || isImeKey(event)) return
      event.preventDefault()
      if (!event.repeat) composer.requestSubmit(sendButton)
    })
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  body.addEventListener('scroll', updateJump, { passive: true })
  const jumpObserver = new ResizeObserver(updateJump)
  jumpObserver.observe(body)
  jumpObserver.observe(log)
  signal.addEventListener('abort', () => jumpObserver.disconnect())
  jump.addEventListener('click', () => {
    if (reducedMotion.matches) return scrollToEnd()
    body.scrollTo({ top: body.scrollHeight, behavior: 'smooth' })
  })

  log.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-retry]') : null
    if (target) retry(target.dataset.retry)
  })

  historyToggle.addEventListener('click', () => {
    if (state.view === 'history') returnToThread()
    else {
      historyToggle.focus({ preventScroll: true })
      void showHistory()
    }
  })
  // Sample the current animated size before reversing. The class always holds
  // the destination, so cancellation cannot leave inline dimensions behind.
  let resizing
  function stopResize() {
    resizing?.cancel()
    resizing = null
  }

  function resizeClassic() {
    const size = () => ({ width: panel.offsetWidth + 'px', height: panel.offsetHeight + 'px' })
    const from = size()
    const top = body.getBoundingClientRect().top
    const row = !body.hidden && !atEnd() && Array.from(log.children).find((el) => el.getBoundingClientRect().bottom > top)
    const before = row && row.getBoundingClientRect()
    const fraction = row && (top - before.top) / before.height
    const scroll = historyPane.scrollTop
    const view = state.view
    const version = threadVersion
    const keepTop = greetingOnly() && !body.scrollTop
    stopResize()
    panel.classList.toggle('expanded')
    labelExpand()
    const to = size()
    const anchor = () => {
      if (version !== threadVersion || view !== state.view) return
      if (body.hidden) historyPane.scrollTop = scroll
      else if (keepTop) body.scrollTop = 0
      else if (row?.isConnected) {
        const rect = row.getBoundingClientRect()
        body.scrollTop += rect.top - body.getBoundingClientRect().top + fraction * rect.height
      } else body.scrollTop = body.scrollHeight
      updateJump()
      if (!state.open) rememberReadingPosition()
    }
    if (reducedMotion.matches || !panel.animate) return anchor()
    const motion = panel.animate([from, to], { duration: 260, easing: 'cubic-bezier(.22,.8,.22,1)' })
    resizing = motion
    const frame = () => {
      if (resizing !== motion) return
      anchor()
      if (motion.playState === 'running') requestAnimationFrame(frame)
      else resizing = null
    }
    frame()
  }

  if (classic) {
    reducedMotion.addEventListener('change', () => resizing?.finish(), { signal })
    window.addEventListener('resize', () => resizing?.finish(), { signal })
  }
  if (expand) {
    // Keep the draft caret on pointer activation. Keyboard focus stays on the toggle.
    expand.addEventListener('mousedown', (event) => event.preventDefault())
    expand.addEventListener('click', resizeClassic)
  }

  newThreadButton.addEventListener('click', startThread)
  historyRetry.addEventListener('click', () => void retryHistory?.())

  min.addEventListener('click', close)
  closeButton.addEventListener('click', () => close())
  retryConnection.addEventListener('click', () => {
    clearTimeout(reconnectTimer)
    reconnectTimer = 0
    void probe()
  })

  document.addEventListener(
    'keydown',
    (event) => {
      if (!state.open || embedded) return
      if (event.key === 'Escape' && !composing && !isImeKey(event)) {
        event.preventDefault()
        event.stopPropagation()
        if (emoji?.close(true)) return
        if (reactions.close(true)) return
        if (classic && !detail.hidden) showDetail(false)
        else close()
        return
      }
      if (event.key !== 'Tab') return
      const list = focusables()
      if (!list.length) return
      const first = list[0]
      const last = list[list.length - 1]
      const active = ctx.root.activeElement
      if (!active) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    },
    { capture: true, signal },
  )

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (state.open && transcriptSession && (event.key === null || event.key === ns + 'visitorToken') &&
        !sessionIsCurrent()) void revalidateSession()
    }, { signal })
    window.addEventListener('offline', () => {
      state.offline = true
      render()
    }, { signal })
    window.addEventListener('online', () => {
      clearTimeout(reconnectTimer)
      reconnectTimer = 0
      void probe()
    }, { signal })
    const viewport = window.visualViewport
    if (viewport) {
      const fit = () => {
        dock.style.setProperty('--rr-widget-vvh', viewport.height + 'px')
        dock.style.setProperty('--rr-widget-vv-top', viewport.offsetTop + 'px')
      }
      viewport.addEventListener('resize', fit, { signal })
      viewport.addEventListener('scroll', fit, { signal })
      fit()
    }
  }

  if (classic) updateView()
  setBusy(false)
  render()

  /** Stop timers and listeners, for a host that unmounts the chat (the practice chat). */
  function destroy() {
    stopResize()
    listening.abort()
    replyController?.abort()
    verification?.abort()
    threadVersion += 1
    clearTimeout(inboxTimer)
    clearTimeout(reconnectTimer)
    panel.remove()
    closeButton.remove()
  }

  function refreshGreeting() {
    if (!greetingOnly()) return
    welcome()
    if (state.open) render(true)
  }
  return { open, close, destroy, pauseSending, refreshGreeting, element: panel }
}
