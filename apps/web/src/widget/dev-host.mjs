/**
 * Local test host for the visitor widget (states A–G). Run after build.mjs:
 *
 *   RR_WIDGET_DEV=1 node apps/web/src/widget/dev-host.mjs
 *
 * Then open http://localhost:3003/#widget-a … #widget-g (also #widget-b-en and
 * #aggressive). It serves the real public/widget.js, the built chat bundle and
 * a fake /api/widget with a fake SSE stream, and refuses to start outside the
 * dev flag. scripts/agent/shots.sh uses the same URL to save the state shots.
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

if (process.env.RR_WIDGET_DEV !== '1' || process.env.NODE_ENV === 'production') {
  throw new Error('Set RR_WIDGET_DEV=1 to start the local widget fixture.')
}

const port = Number(process.env.LANE_PORT || 3003)
const site = 'https://workoptional.ai/'

const copy = {
  vi: {
    name: 'Tư vấn WorkOptional',
    greeting: 'Chào anh/chị, em giúp gì về sách WorkOptional được ạ?',
    away: 'Hiện em tạm không trả lời được. Anh/chị có thể gửi tin nhắn và để lại email để đội hỗ trợ liên hệ.',
    questions: ['Sách có bản ebook không?', 'Khi nào phát hành?', 'Mua ở đâu?'],
    answer:
      'Dạ có ạ. Sách có hai bản:\n- **Bản in**, giao tận nơi\n- **Ebook**, gửi qua email\nAnh/chị xem chi tiết ở [trang đặt sách ↗](' +
      site +
      ')',
    source: 'Đặt sách · workoptional',
    handoff:
      'Đơn số lượng lớn cần người phụ trách báo giá riêng ạ. Mình đã chuyển câu hỏi của bạn cho đội hỗ trợ.',
    short: 'Dạ có ạ, ebook gửi qua email sau khi đặt.',
    shortSource: 'Đặt sách',
    followUp: 'Mua ở đâu?',
  },
  en: {
    name: 'WorkOptional support',
    greeting: 'Hi, how can I help you with the WorkOptional book?',
    away: 'I’m away right now. You can send a message and leave an email for the team to follow up.',
    questions: ['Is there an ebook?', 'When is it out?', 'Where can I buy it?'],
    answer:
      'Yes. The book comes in two versions:\n- **Print**, delivered to your door\n- **Ebook**, sent by email\nSee [the book page ↗](' +
      site +
      ')',
    source: 'Book page · workoptional',
    handoff: 'Bulk orders need a person to quote them. I’ve passed your question to the team.',
    short: 'Yes, the ebook is emailed after you order.',
    shortSource: 'Book page',
    followUp: 'Where can I buy it?',
  },
}

let tick = 0
const message = (id, from, text, extra) => ({
  id,
  from,
  text,
  at: new Date(Date.UTC(2026, 11, 11, 9, 0, tick++)).toISOString(),
  ...extra,
})

function demo(state, lang) {
  const t = copy[lang]
  const sources = [{ title: t.source, url: site }]
  if (state === 'c') {
    return {
      conversation: 'conv-demo-c',
      log: [
        message('c-1', 'visitor', t.questions[0]),
        message('c-2', 'coco', t.answer, { sources }),
        message('c-3', 'visitor', t.questions[1]),
      ],
      typing: true,
    }
  }
  if (state === 'd') {
    return {
      conversation: 'conv-demo-d',
      log: [
        message('d-1', 'visitor', lang === 'vi' ? 'Tôi muốn mua 50 cuốn cho công ty' : 'I want to buy 50 copies for my company'),
        message('d-2', 'coco', t.handoff),
      ],
      handedOver: true,
    }
  }
  if (state === 'e') {
    return {
      conversation: 'conv-demo-e',
      log: [message('e-0', 'coco', t.greeting), message('e-1', 'visitor', t.questions[2])],
      failed: [{ id: 'e-1', text: t.questions[2] }],
    }
  }
  if (state === 'g') {
    return {
      conversation: 'conv-demo-g',
      log: [
        message('g-1', 'visitor', t.questions[0]),
        message('g-2', 'coco', t.short, { sources: [{ title: t.shortSource, url: site }], suggestions: [t.followUp] }),
      ],
    }
  }
  return {}
}

function config(state, lang) {
  const t = copy[lang]
  return {
    ok: true,
    name: t.name,
    brand: 'WorkOptional',
    greeting: t.greeting,
    awayGreeting: t.away,
    accent: '#0F3D3E',
    launcherLabel: lang === 'vi' ? 'Hỏi về sách' : 'Ask about the book',
    suggestedQuestions: t.questions,
    position: 'right',
    proactiveDelayMs: state === 'a' ? 150 : null,
    offHours: state === 'f',
    handedOver: state === 'd',
    streaming: true,
    streamUrl: '/api/widget/stream',
    privacyUrl: 'https://workoptional.ai/privacy',
  }
}

function host() {
  const page =
    '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">' +
    '<title>WorkOptional widget test host</title><style>' +
    'html,body{min-height:100%;margin:0}body{font:16px system-ui;color:#334155;background:#f5f6f8}' +
    'main{padding:32px}h1{font-size:24px;margin:0;font-weight:600}p{margin:8px 0;color:#5b6270}' +
    '</style></head><body><main><h1>WorkOptional</h1><p>Widget test host. States A–G live at #widget-a … #widget-g.</p></main>' +
    '<script>(async () => {\n' +
    'const hash = location.hash.slice(1)\n' +
    'const aggressive = hash === "aggressive"\n' +
    'const english = /-en$/.test(hash)\n' +
    'const match = hash.match(/^widget-([a-g])(-en)?$/)\nconst state = aggressive || hash === "closed" ? "b" : match ? match[1] : "b"\n' +
    'if (english) document.documentElement.lang = "en"\n' +
    'if (aggressive) document.head.insertAdjacentHTML("beforeend","<style>*{all:unset!important;font:80px fantasy!important;color:magenta!important}html,body{display:block!important;overflow-wrap:anywhere!important}</style>")\n' +
    'const lang = english ? "en" : "vi"\n' +
    'const demo = await (await fetch("/demo/" + state + "?lang=" + lang)).json()\n' +
    'const ns = "rr-widget:" + state + ":"\n' +
    'if (demo.log) localStorage.setItem(ns + "log", JSON.stringify(demo.log))\n' +
    'if (demo.failed) localStorage.setItem(ns + "failed", JSON.stringify(demo.failed))\n' +
    'if (demo.conversation) localStorage.setItem(ns + "conversation", demo.conversation)\n' +
    'const script = document.createElement("script")\n' +
    'script.src = "/widget.js"; script.async = true\n' +
    'script.dataset.rrWidget = state; script.dataset.rrDev = "1"\n' +
    'if (state !== "a" && hash !== "closed" && !hash.startsWith("chat")) script.dataset.rrOpen = "1"\n' +
    'document.body.append(script)\n' +
    '})()</script></body></html>'
  return page
}

const files = {
  '/widget-look.js': new URL('../../public/widget-look.js', import.meta.url),
  '/widget.js': new URL('../../public/widget.js', import.meta.url),
  '/dist/rr-widget-emoji.js': new URL('../../public/dist/rr-widget-emoji.js', import.meta.url),
  '/dist/rr-widget-chat.js': new URL('../../public/dist/rr-widget-chat.js', import.meta.url),
}

const language = new Map()
const conversations = new Map()
const sent = new Map()
const retried = new Set()

const json = (res, body, status = 200) =>
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    return {}
  }
}

async function api(req, res) {
  const body = await readBody(req)
  const key = String(body.key || '')
  const lang = language.get(key) || 'vi'
  const state = /^[a-g]$/.test(key) ? key : 'b'
  const visitor = String(body.visitorToken || '')

  if (body.action === 'config') {
    language.set(key, body.language === 'en' ? 'en' : 'vi')
    const session = visitor || randomUUID()
    const initial = demo(state, language.get(key)).conversation
    if (initial && !conversations.has(session)) conversations.set(session, initial)
    return json(res, {
      ...config(state, language.get(key)),
      visitorToken: session,
      sessionResumed: true,
    })
  }
  // E is the lost-connection state: the page and config load, chat calls fail.
  if (state === 'e') return json(res, { ok: false, error: 'network' })
  if (body.action === 'send') {
    if (body.text === 'Please retry' && !retried.has(visitor)) {
      retried.add(visitor)
      return json(res, { ok: false, error: 'network' })
    }
    const conversation = conversations.get(visitor) || 'conv-' + visitor
    conversations.set(visitor, conversation)
    const entry = message('s-' + Date.now(), 'visitor', String(body.text || ''))
    const list = sent.get(visitor) || []
    list.push(entry)
    sent.set(visitor, list)
    return json(res, { ok: true, conversation, message: entry, replyState: state === 'd' || state === 'f' ? 'held' : 'pending' }, 201)
  }
  if (body.action === 'poll') {
    const data = demo(state, lang)
    return json(res, {
      ok: true,
      messages: data.log || [],
      typing: data.typing === true,
      handedOver: data.handedOver === true || (state === 'f' && conversations.has(visitor)),
      contactSent: false,
    })
  }
  if (body.action === 'contact') {
    return json(res, { ok: Boolean(conversations.get(visitor) === body.conversation &&
      typeof body.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) })
  }
  return json(res, { ok: false, error: 'unknown_action' }, 400)
}

async function stream(req, res) {
  const body = await readBody(req)
  const key = String(body.key || '')
  const lang = language.get(key) || 'vi'
  const t = copy[lang]
  const visitor = String(body.visitorToken || '')
  const mine = sent.get(visitor) || []
  const question = mine.find((entry) => entry.id === body.messageId)
  if (!question) return json(res, { ok: false, error: 'unknown_message' }, 404)

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
  const first = lang === 'vi' ? 'Dạ có ạ. ' : 'Yes. '
  await wait(50)
  res.write('event: delta\ndata: ' + JSON.stringify({ text: first }) + '\r\n\r\n')
  await wait(300)
  res.write('event: delta\ndata: ' + JSON.stringify({ text: t.answer.slice(first.length) }) + '\n\n')
  await wait(300)
  const reply = message('r-' + Date.now(), 'coco', t.answer, { sources: [{ title: t.source, url: site }] })
  res.end('event: done\ndata: ' + JSON.stringify({ message: reply, contactSent: false }) + '\n\n')
}

async function serve(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost')
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) return res.end(host())
  if (req.method === 'GET' && pathname.startsWith('/demo/')) {
    const state = pathname.slice('/demo/'.length)
    return json(res, demo(state, searchParams.get('lang') === 'en' ? 'en' : 'vi'))
  }
  if (req.method === 'GET' && Object.hasOwn(files, pathname)) {
    const file = await readFile(files[pathname])
    return res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(file)
  }
  if (pathname === '/api/widget/stream') return stream(req, res)
  if (pathname === '/api/widget') return api(req, res)
  res.writeHead(404).end()
}

createServer((req, res) => void serve(req, res).catch((error) => {
  console.error(error)
  res.writeHead(500).end()
})).listen(port, '127.0.0.1', () => console.log('Widget fixture at http://localhost:' + port))
