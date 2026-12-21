// Browser check for the visitor widget against the dev fixture.
//
//   RR_WIDGET_DEV=1 LANE_PORT=3003 node apps/web/src/widget/dev-host.mjs &
//   node apps/web/src/widget/browser-check.mjs
//
// Uses the workspace's Playwright install. It clicks through every behaviour
// the state shots cannot show: lazy loading, streaming, markdown, sources,
// keyboard, persistence, retry, English, mobile full screen and isolation.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const base = 'http://localhost:' + (process.env.LANE_PORT || 3003)
const browser = await chromium.launch()
const checks = []
const check = (name) => {
  checks.push(name)
  console.log('PASS ' + name)
}
const settle = (locator) => locator.evaluate(async (el) => {
  await Promise.allSettled(el.getAnimations({ subtree: true }).map((motion) => motion.finished))
})
const shadowActive = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('[data-rr-chat]')
    const active = host && host.shadowRoot && host.shadowRoot.activeElement
    return active ? active.className || active.tagName.toLowerCase() : null
  })

try {
  {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    const start = Date.now()
    await page.clock.setFixedTime(start)
    const greetingRules = {
      pages: [{ path: '/guide', text: 'Guide' }, { path: '/guide/start', text: 'Start here' }],
      rememberMinutes: 60, notice: 'AI test notice', privacyUrl: '/privacy',
    }
    await page.route('**/api/widget?*', async route => {
      if (route.request().postDataJSON().action !== 'config') return route.continue()
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...await response.json(), greeting: 'Default', greetingRules,
        panelStyle: { avatarStrokeWidth: 2, avatarStrokeColor: '#ffffff' },
        avatarUrl: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=' } })
    })
    const path = value => page.evaluate(url => history.pushState({}, '', url), value)
    await page.goto(base + '/#widget-a-en')
    const floating = page.locator('.greeting')
    await floating.getByText('Default').waitFor()
    await path('/guide/start/index.html?q=1#part')
    await floating.getByText('Start here').waitFor()
    await page.locator('.dismiss').click()
    await page.clock.setFixedTime(start + 6 * 60000)
    greetingRules.rememberMinutes = 5
    await page.goto(base + '/#widget-a-en')
    await page.locator('.dismiss').click()
    greetingRules.rememberMinutes = 0
    await page.reload()
    await floating.waitFor()
    const avatarSize = selector => page.locator(selector).evaluate(el => [el.offsetWidth, getComputedStyle(el).borderTopWidth])
    assert.deepEqual(await avatarSize('.orb img'), [54, '2px'])
    await path('/guideposts')
    await page.locator('.launch').click()
    const welcome = page.locator('.row[data-id="greeting"]')
    await welcome.getByText('Default').waitFor()
    await path('/guide/other/')
    await welcome.getByText('Guide').waitFor()
    assert.deepEqual(await avatarSize('.avatar img'), [32, '2px'])
    const note = page.locator('.aiNotice')
    assert.equal(await note.count(), 0)
    await page.locator('.chip').first().click()
    await note.waitFor()
    assert.equal(await note.locator('a').getAttribute('href'), base + '/privacy')
    await path('/#widget-a-en')
    assert.equal(await welcome.innerText(), 'Guide')
    await page.locator('.input').fill('Another question')
    await page.locator('.input').press('Enter')
    await page.locator('.bubble.me').nth(1).waitFor()
    assert.equal(await note.count(), 1)
    await page.reload()
    await page.locator('.launch').click()
    await note.waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('rr-widget:a:transcript').includes('AI test notice')), false)
    const deadline = () => page.evaluate(() => localStorage.getItem('rr-widget:a:greetingUntil'))
    const beforeNew = await deadline()
    await path('/guide/start/more?query#fragment')
    assert.equal(await welcome.innerText(), 'Guide')
    await page.locator('.newThread').click()
    assert.equal(await welcome.innerText(), 'Start here')
    assert.equal(await note.count(), 0)
    await page.locator('.input').fill('Please retry')
    await page.locator('.input').press('Enter')
    const retry = page.getByRole('button', { name: 'Send again' })
    await retry.waitFor()
    assert.equal(await note.count(), 0)
    await retry.click()
    await note.waitFor()
    await path('/guideposts')
    assert.equal(await welcome.innerText(), 'Start here')
    await page.locator('.newThread').click()
    assert.equal(await welcome.innerText(), 'Default')
    assert.equal(await note.count(), 0)
    assert.equal(await deadline(), beforeNew)
    check('explicit new chats use current page rules or fallback without changing cooldown or active transcripts')
    check('SPA greetings, shorter/off cooldown, avatar stroke and one private UI notice per thread')
    await page.close()
  }
  // The cooldown belongs to this widget on this origin, not the chat session.
  for (const width of [1440, 390]) {
    const mobile = width === 390
    const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, hasTouch: mobile, reducedMotion: 'reduce' })
    const page = await context.newPage()
    const start = Date.now()
    const expiry = start + 30 * 60 * 1000
    const key = 'rr-widget:a:greetingUntil'
    const read = () => page.evaluate(k => localStorage.getItem(k), key)
    const hash = mobile ? '#widget-a' : '#widget-a-en'
    const dismiss = page.getByRole('button', { name: mobile ? 'Tắt lời chào' : 'Dismiss greeting' })
    const launch = page.locator('.launch')
    await page.clock.setFixedTime(start)
    await page.goto(base + '/' + hash)
    await dismiss.waitFor({ timeout: 5000 })
    const box = await dismiss.boundingBox()
    assert.ok(box.width >= 44 && box.height >= 44 && box.y >= 0 && box.x + box.width <= width)
    assert.equal(await dismiss.innerText(), '×')
    const greeting = await page.locator('.greeting span').first().innerText()
    const other = await context.newPage()
    await other.clock.setFixedTime(start)
    await other.goto(base + '/' + hash)
    await other.locator('.dismiss').waitFor({ timeout: 5000 })
    if (mobile) await dismiss.tap()
    else {
      await dismiss.press('Enter')
      assert.equal(await shadowActive(page), 'launch')
    }
    await other.locator('.dismiss').waitFor({ state: 'hidden', timeout: 3000 })
    await other.close()
    assert.equal(await read(), String(expiry))
    await page.clock.setFixedTime(expiry - 1)
    await page.goto(base + '/index.html' + hash)
    await launch.waitFor()
    await page.waitForTimeout(300) // the host delays the greeting by 150 ms
    assert.equal(await dismiss.isVisible(), false)
    assert.equal(await read(), String(expiry))
    await launch.click()
    await page.getByRole('dialog').getByText(greeting, { exact: true }).waitFor({ timeout: 5000 })
    assert.equal(await read(), String(expiry))
    await page.clock.setFixedTime(expiry)
    await page.reload()
    await dismiss.waitFor({ timeout: 5000 })
    await launch.click()
    await page.getByRole('dialog').waitFor()
    assert.equal(await read(), String(expiry), 'opening alone must not reset the clock')
    check(width + ' px greeting close, tab sync, navigation, manual open and 30-minute expiry')
    await context.close()
  }

  {
    const page = await browser.newPage()
    const now = Date.now()
    const key = 'rr-widget:a:greetingUntil'
    const deadline = String(now + 1800000)
    await page.clock.setFixedTime(now)
    let duration = 250
    await page.route('**/api/widget?*', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...await response.json(), proactiveDurationMs: duration } })
    })
    await page.goto(base + '/#widget-a')
    const close = page.locator('.dismiss')
    await close.waitFor({ timeout: 5000 })
    await close.waitFor({ state: 'hidden', timeout: 3000 })
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), deadline)
    await page.reload()
    await page.locator('.launch').waitFor()
    await page.waitForTimeout(300)
    assert.equal(await close.isVisible(), false)
    await page.evaluate(k => localStorage.removeItem(k), key)
    duration = 0
    await page.reload()
    await page.locator('.launch').waitFor()
    await page.waitForTimeout(300)
    assert.equal(await close.isVisible(), false)
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null)
    check('automatic greeting dismissal survives reload and disabled greetings stay disabled')
    await page.close()
  }

  // Registered host properties also apply inside shadow roots.
  for (const width of [1440, 390]) {
    for (const [accent, ink] of [['#102040', 'rgb(255, 255, 255)'], ['#ffeb99', 'rgb(0, 0, 0)']]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' })
      await page.route('**/api/widget?*', async (route) => {
        if (route.request().postDataJSON().action !== 'config') return route.continue()
        const response = await route.fetch()
        await route.fulfill({ response, json: { ...await response.json(), accent } })
      })
      await page.goto(base + '/#closed')
      await page.addStyleTag({ content: `
        @property --ink { syntax: "<color>"; inherits: false; initial-value: #1c1f24 }
        @property --accent { syntax: "<color>"; inherits: false; initial-value: hotpink }
        @property --accent-on-white { syntax: "<color>"; inherits: false; initial-value: white }
        :root { --ink: #111827; -webkit-text-fill-color: #111827 }
        ::selection { background: navy; color: navy }
      ` })
      const background = accent === '#102040' ? 'rgb(16, 32, 64)' : 'rgb(255, 235, 153)'
      const verify = async (selector, bg = false, color = ink) => {
        const el = page.locator(selector).first()
        await el.waitFor({ state: 'visible', timeout: 5000 })
        const styles = await el.evaluate((node) => {
          const style = getComputedStyle(node)
          return [style.color, style.webkitTextFillColor, style.backgroundColor]
        })
        assert.deepEqual(styles.slice(0, 2), [color, color], selector)
        if (bg) assert.equal(styles[2], background, selector)
      }
      await verify('.orb', true)
      await page.locator('.launch').click()
      await verify('.head', true)
      await verify('.head .name')
      assert.equal(await page.locator('.head .min svg').evaluate((el) => getComputedStyle(el).stroke), ink)
      await verify('.chip', false, accent === '#102040' ? background : 'rgb(28, 31, 36)')
      await page.locator('.input').fill('Hello')
      await verify('.send', true)
      await verify('.send [aria-hidden]')
      await page.locator('.send').click()
      await verify('.bubble.me', true)
      const selection = await page.locator('.bubble.me').first().evaluate((node) => {
        const style = getComputedStyle(node, '::selection')
        return [style.color, style.backgroundColor]
      })
      assert.deepEqual(selection, ['rgb(255, 255, 255)', 'rgb(21, 87, 176)'])
      check(width + ' px isolates ' + accent + ' launcher, header, controls, visitor text and selection')
      await page.close()
    }
  }

  // ── B: open, stream, markdown, sources, Esc, persistence, retry ──────────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const requests = []
    page.on('request', (request) => requests.push(new URL(request.url()).pathname))
    page.on('pageerror', (error) => assert.fail('page error: ' + error.message))
    page.on('console', (message) => message.type() === 'error' && assert.fail('console error: ' + message.text()))

    await page.goto(base + '/#closed')
    const launch = page.getByRole('button', { name: 'Hỏi về sách', exact: true })
    await launch.waitFor({ timeout: 5000 })
    assert.equal(requests.includes('/dist/rr-widget-chat.js'), false, 'bundle must load only on open')
    check('loader renders the launcher before the chat bundle loads')

    await launch.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    assert.equal(requests.includes('/dist/rr-widget-chat.js'), true, 'bundle loads on first open')
    check('first open lazy-loads the chat bundle')

    const input = dialog.getByRole('textbox', { name: 'Tin nhắn' })
    await input.waitFor()
    assert.equal(await shadowActive(page), 'input')
    check('focus moves into the composer')

    await dialog.getByRole('button', { name: 'Sách có bản ebook không?' }).click()
    await dialog.getByRole('status', { name: 'Đang trả lời…' }).waitFor({ timeout: 4000 })
    check('quick reply sends and the typing dots show')

    const link = dialog.getByRole('link', { name: 'trang đặt sách ↗' })
    await link.waitFor({ timeout: 8000 })
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer nofollow')
    assert.equal(await dialog.getByText('Bản in', { exact: true }).count(), 1)
    assert.equal(await page.getByRole('status', { name: 'Đang trả lời…' }).count(), 0)
    assert.equal(await dialog.locator('.sources').count(), 0)
    check('streamed reply renders list, bold and safe link without a sources footer')

    const chips = await dialog.getByRole('button', { name: 'Khi nào phát hành?' }).count()
    assert.equal(chips, 0, 'suggestions hide after the first message')
    check('suggested questions hide after the first message')

    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await shadowActive(page), 'launch')
    check('Esc closes the panel and returns focus to the launcher')

    await page.reload()
    await launch.click()
    await dialog.getByRole('link', { name: 'trang đặt sách ↗' }).waitFor({ timeout: 5000 })
    assert.equal(await dialog.locator('.sources').count(), 0)
    check('conversation survives a page reload without a sources footer')

    await dialog.getByRole('textbox', { name: 'Tin nhắn' }).fill('Please retry')
    await dialog.getByRole('textbox', { name: 'Tin nhắn' }).press('Enter')
    await dialog.getByText('Chưa gửi được', { exact: false }).first().waitFor({ timeout: 5000 })
    check('a failed send stays with Gửi lại')

    await dialog.getByRole('button', { name: 'Gửi lại' }).click()
    await dialog.getByText('Chưa gửi được', { exact: false }).first().waitFor({ state: 'hidden', timeout: 8000 })
    assert.equal(await dialog.getByText('Please retry', { exact: true }).count(), 1)
    check('Gửi lại sends the kept message once')

    await context.close()
  }

  // ── English from the page language ───────────────────────────────────────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.goto(base + '/#widget-b-en')
    const dialog = page.getByRole('dialog')
    await dialog.waitFor({ timeout: 5000 })
    await settle(dialog)
    const name = dialog.getByRole('button', { name: 'WorkOptional support' })
    await name.press('Enter')
    await dialog.getByText('Usually replies in seconds', { exact: false }).waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await dialog.locator('.detail').isVisible(), false)
    await dialog.getByRole('textbox', { name: 'Message' }).waitFor()
    await dialog.getByText('Answered by WorkOptional support – AI assistant', { exact: true }).waitFor()
    const expand = dialog.getByRole('button', { name: 'Expand chat' })
    await expand.press('Enter')
    const collapse = dialog.getByRole('button', { name: 'Collapse chat' })
    assert.ok(await collapse.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'))
    await collapse.press('Space')
    await settle(dialog)
    assert.equal((await dialog.boundingBox()).width, 360)
    check('English resize controls retain visible keyboard focus')
    await context.close()
  }

  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({ viewport: { width: 820, height: 900 }, reducedMotion })
    const page = await context.newPage()
    const agent = 'WorkOptional AI Customer Success Assistant'
    await page.route('**/api/widget?*', async (route) => {
      const { action } = route.request().postDataJSON()
      if (action === 'history') return route.fulfill({ json: { ok: true, threads: [] } })
      if (action !== 'config') return route.continue()
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...await response.json(), name: agent } })
    })
    await page.goto(base + '/#widget-b-en')
    const dialog = page.getByRole('dialog')
    await settle(dialog)
    const header = dialog.locator('header')
    assert.equal((await header.boundingBox()).height, 56)
    assert.equal(await dialog.locator('.threadNav').count(), 0)
    const name = header.getByRole('button', { name: agent })
    assert.ok(await name.evaluate((el) => el.scrollWidth > el.clientWidth))
    await name.click()
    assert.equal(await dialog.locator('.detail').textContent(), agent + ' · Usually replies in seconds')
    const input = dialog.getByRole('textbox')
    await input.fill('Unsent')
    await header.getByRole('button', { name: 'Conversation history' }).click()
    await dialog.getByText('No conversations yet').waitFor()
    assert.ok(await dialog.getByText('Your chats with ' + agent + ' will appear here once you send a message.').isVisible())
    assert.equal((await dialog.boundingBox()).height, 520)
    assert.ok(await header.getByText('Conversations', { exact: true }).isVisible())
    await header.getByRole('button', { name: 'Back to conversation' }).click()
    assert.equal(await input.inputValue(), 'Unsent')
    assert.equal(await shadowActive(page), 'input')
    await settle(dialog)
    const moving = reducedMotion === 'no-preference'
    // Sample mid-animation deterministically, then interrupt before completion.
    // Sample both directions in one frame. A frame between the two
    // paused animations would make the resize loop treat the first as done.
    const [wider, narrower] = await dialog.evaluate((panel) => {
      const resize = () => {
        panel.querySelector('.expand').click()
        const animation = panel.getAnimations()[0]
        if (animation) {
          animation.pause()
          animation.currentTime = 90
        }
        return panel.offsetWidth
      }
      return [resize(), resize()]
    })
    if (moving) assert.ok(wider > narrower && narrower > 360 && wider < 680)
    else assert.deepEqual([wider, narrower], [680, 360])
    await dialog.evaluate((panel) => panel.getAnimations().forEach((animation) => animation.finish()))
    const panel = page.locator('.panel')
    const transitions = await panel.evaluate((el) => {
      const launch = el.getRootNode().querySelector('.launch')
      el.querySelector('.min').click()
      const closing = el.getAnimations()
      closing.forEach((motion) => { motion.currentTime = 80 })
      el.getBoundingClientRect()
      launch.click()
      return [closing.length, el.getAnimations().length]
    })
    assert.ok(transitions.every((count) => moving ? count > 0 : count === 0))
    await settle(dialog)
    assert.equal(await input.inputValue(), 'Unsent')
    assert.equal((await dialog.boundingBox()).width, 360)
    await header.getByRole('button', { name: 'Conversation history' }).click()
    await dialog.getByRole('button', { name: 'Start a conversation' }).click()
    assert.equal(await shadowActive(page), 'input')
    check('compact header, empty history, draft and interrupted resize/close with motion ' + reducedMotion)
    await context.close()
  }

  // A long first greeting and its suggestions share the scrollable transcript.
  {
    const context = await browser.newContext({ viewport: { width: 820, height: 900 } })
    const page = await context.newPage()
    const greeting = 'Welcome to WorkOptional. '.repeat(18).slice(0, 393)
    const suggestedQuestions = [
      'What is The Ten Commandments for the AI Age about?',
      'Where can I reserve or buy The Ten Commandments for the AI Age?',
      'Can you do AI transformation for my company?',
    ]
    await page.route('**/api/widget?*', async (route) => {
      if (route.request().postDataJSON().action !== 'config') return route.continue()
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...await response.json(), greeting, suggestedQuestions } })
    })
    await page.goto(base + '/#widget-b-en')
    const dialog = page.getByRole('dialog')
    const body = dialog.locator('.body')
    await dialog.getByText(greeting).waitFor({ timeout: 5000 })
    assert.ok(await body.evaluate((el) => el.scrollHeight > el.clientHeight))
    assert.equal(await body.evaluate((el) => el.scrollTop), 0)
    assert.equal(await dialog.locator('.jump').isVisible(), false)
    assert.equal(await dialog.locator('.chip').count(), 3)
    const last = dialog.getByRole('button', { name: suggestedQuestions[2] })
    await last.scrollIntoViewIfNeeded()
    assert.ok(await body.evaluate((el) => el.scrollTop > 0))
    await last.click()
    await dialog.locator('.bubble.me').waitFor()
    assert.ok(await body.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop <= 8))
    check('long first greeting starts at top without jump, suggestions scroll and send follows')
    await context.close()
  }

  // A saved thread uses the same visitor rendering and keeps its reading position.
  for (const width of [820, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    const page = await context.newPage()
    const at = new Date().toISOString()
    const messages = Array.from({ length: 30 }, (_, index) => ({
      id: 'saved-' + index, at, from: 'coco',
      text: 'WorkOptional '.repeat(10) + '[Book ' + index + '](https://workoptional.ai/)',
      sources: [{ title: 'Reference', url: 'https://workoptional.ai/' }],
    }))
    await page.route('**/api/widget?*', (route) => {
      const { action } = route.request().postDataJSON()
      if (action === 'history') return route.fulfill({ json: {
        ok: true, threads: [
          ...messages.map(({ id }) => ({ id, preview: 'Previous conversation ' + id, at })),
          { id: 'saved', preview: 'Saved thread', at },
        ],
      } })
      if (action === 'open_thread') return route.fulfill({ json: { ok: true, conversation: 'saved', messages } })
      return route.continue()
    })
    await page.goto(base + '/#widget-b')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Lịch sử trò chuyện' }).click()
    const saved = dialog.getByText('Saved thread')
    await saved.scrollIntoViewIfNeeded()
    assert.ok(await dialog.locator('.historyPane').evaluate((el) => el.scrollTop > 0))
    assert.equal((await dialog.boundingBox()).height, 520)
    assert.ok(await dialog.getByText('Cuộc trò chuyện', { exact: true }).isVisible())
    await saved.click()
    const link = dialog.getByRole('link', { name: 'Book 10', exact: true })
    await link.waitFor()
    assert.equal(await dialog.locator('.sources').count(), 0)
    const input = dialog.getByRole('textbox', { name: 'Tin nhắn' })
    await input.fill('Draft')
    await link.evaluate((el) => el.closest('.row').scrollIntoView({ block: 'start' }))
    for (const name of ['Mở rộng chat', 'Thu gọn chat']) {
      await dialog.getByRole('button', { name }).click()
      await settle(dialog)
      const box = await dialog.boundingBox()
      assert.ok(name === 'Mở rộng chat' ? box.width > 360 : box.width === 360)
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width)
      assert.equal(await shadowActive(page), 'input')
      assert.equal(await input.inputValue(), 'Draft')
      assert.ok(await link.evaluate((el) => {
        const body = el.closest('.body').getBoundingClientRect()
        const rect = el.getBoundingClientRect()
        return rect.top >= body.top && rect.bottom <= body.bottom
      }))
    }
    await dialog.locator('.historyToggle').click()
    await saved.waitFor()
    await dialog.locator('.historyToggle').click()
    assert.equal(await input.inputValue(), 'Draft')
    assert.ok(await link.evaluate((el) => {
      const top = el.getBoundingClientRect().top
      const bounds = el.closest('.body').getBoundingClientRect()
      return top >= bounds.top && top < bounds.bottom
    }))
    await dialog.getByRole('button', { name: 'Cuộc trò chuyện mới' }).click()
    assert.equal(await link.count(), 0)
    check(width + ' px history keeps links without sources, resize preserves draft and scroll, new chat works')
    await context.close()
  }

  // ── Aggressive host CSS cannot reach inside the shadow root ───────────────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.goto(base + '/#aggressive')
    await page.getByRole('dialog').waitFor({ timeout: 5000 })
    await settle(page.getByRole('dialog'))
    const metrics = await page.evaluate(() => {
      const host = document.querySelector('[data-rr-chat]')
      const root = host.shadowRoot
      const bubble = root.querySelector('.bubble.them')
      const panel = root.querySelector('.panel')
      return {
        font: bubble ? getComputedStyle(bubble).fontSize : null,
        family: bubble ? getComputedStyle(bubble).fontFamily : null,
        width: panel ? Math.round(panel.getBoundingClientRect().width) : null,
      }
    })
    assert.equal(metrics.font, '14px') // Widget design board size
    assert.equal(metrics.width, 360)
    assert.equal(/fantasy|80px/i.test(metrics.family), false)
    check('host page * { all: unset; font: 80px } leaves the widget unchanged')
    await context.close()
  }

  // ── A #chat link opens the chat, even when the site handles the click ────
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.on('pageerror', (error) => assert.fail('page error: ' + error.message))
    await page.goto(base + '/#closed')
    await page.getByRole('button', { name: 'Hỏi về sách', exact: true }).waitFor({ timeout: 5000 })
    await page.evaluate(() => {
      const link = document.createElement('a')
      link.href = '#chat?ask=What%20is%20the%20agent%20map%3F'
      link.textContent = 'See the agent map'
      // Like the customer's site: its own handler takes the click.
      link.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation() })
      document.querySelector('main').append(link)
    })
    await page.getByRole('link', { name: 'See the agent map' }).click()
    const input = page.getByRole('dialog').getByRole('textbox', { name: 'Tin nhắn' })
    await input.waitFor({ timeout: 5000 })
    assert.equal(await input.inputValue(), 'What is the agent map?')
    assert.equal(new URL(page.url()).hash, '#closed', 'the page does not jump to the anchor')
    check('a #chat link opens the chat and fills its question')

    await page.goto(base + '/#chat')
    await page.getByRole('dialog').getByRole('textbox', { name: 'Tin nhắn' }).waitFor({ timeout: 5000 })
    check('a page opened at #chat opens with the chat open')
    await context.close()
  }

  for (const [width, height] of [[320, 640], [390, 844], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true })
    const page = await context.newPage()
    await page.goto(base + '/#widget-g')
    const panel = page.getByRole('dialog')
    await panel.waitFor({ timeout: 5000 })
    await settle(panel)
    const box = await panel.boundingBox()
    assert.equal(Math.round(box.width), width)
    assert.equal(Math.round(box.height), height)
    assert.equal(await page.locator('[data-rr-chat]').locator('.close').isVisible(), false)
    assert.equal(await panel.locator('.expand').isVisible(), false)
    check(width + ' px touch opens full screen and hides resize and floating close controls')
    await context.close()
  }

  for (const [width, action] of [[390, 'touch'], [820, 'keyboard'], [1440, 'click']]) {
    const reduced = action === 'keyboard'
    const context = await browser.newContext({
      viewport: { width, height: 844 }, hasTouch: action === 'touch',
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    const page = await context.newPage()
    const label = reduced ? 'Đến tin nhắn mới nhất' : 'Jump to latest'
    await page.route('**/api/widget/stream?*', (route) => route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: done\ndata: ' + JSON.stringify({
        contactSent: false,
        message: { id: 'long-answer', from: 'coco', offerEmail: reduced, text: 'Earlier paragraph.\n\n'.repeat(60) + 'Latest paragraph.' },
      }) + '\n\n',
    }))
    await page.goto(base + (reduced ? '/#widget-b' : '/#widget-b-en'))
    const dialog = page.getByRole('dialog')
    const body = dialog.locator('.body')
    const jump = dialog.getByRole('button', { name: label })
    const input = dialog.getByRole('textbox')
    await input.fill('Tell me more')
    if (action === 'touch') await dialog.locator('.send').tap()
    else await input.press('Enter')
    await body.getByText('Latest paragraph.').waitFor({ timeout: 5000 })
    await settle(dialog)
    const fullHeight = await body.evaluate((el) => el.clientHeight)
    const end = await body.evaluate((el) => el.scrollTop)
    assert.ok(end > 200)
    assert.equal(await dialog.locator('.jump').isVisible(), false)
    await body.evaluate((el) => { el.scrollTop = 100 })
    await jump.waitFor({ timeout: 2000 })
    await settle(dialog)
    assert.equal(await body.evaluate((el) => el.scrollTop), 100)
    assert.equal(await jump.getAttribute('title'), label)
    assert.equal(await jump.textContent(), '')
    assert.equal(await jump.locator('svg').count(), 1)
    const button = await jump.boundingBox()
    const transcript = await body.boundingBox()
    const composer = await dialog.locator('.composer').boundingBox()
    assert.equal(button.width, button.height)
    assert.equal(await body.evaluate((el) => el.clientHeight), fullHeight)
    assert.ok(Math.abs(button.x + button.width - composer.x - composer.width) < 6)
    assert.ok(button.y > transcript.y && button.y + button.height < composer.y)
    assert.ok(Math.abs(transcript.y + transcript.height - button.y - button.height - 8) <= 2)
    if (reduced) await jump.press('Enter')
    else if (action === 'touch') await jump.tap()
    else await jump.click()
    await jump.waitFor({ state: 'hidden', timeout: 3000 })
    if (reduced) assert.equal(await shadowActive(page), 'body')
    assert.equal(await body.evaluate((el) => el.clientHeight), fullHeight)
    assert.equal(await body.evaluate((el) => el.scrollTop), end)
    // Scrolling a contact action into the corner must leave it usable.
    await body.evaluate((el) => { el.scrollTop -= 20 })
    if (reduced) {
      const send = dialog.locator('.contactSend')
      await send.waitFor()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await dialog.locator('.jump').isVisible(), false)
      await send.click({ trial: true })
    } else await jump.waitFor({ timeout: 2000 })
    await body.evaluate((el, top) => { el.scrollTop = top }, end)
    await jump.waitFor({ state: 'hidden', timeout: 2000 })
    assert.equal(await body.evaluate((el) => el.clientHeight), fullHeight)
    check(width + ' px ' + action + ' floats at bottom right without reflow or blocking contact Send')
    await context.close()
  }

  for (const width of [390, 820, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } })
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    const literal = '<span title="edition">Bản in</span>'
    const visitorText = [
      literal, '**đậm**', '*nghiêng*', '`mã & chữ`', '&lt;em&gt;',
      '[Web](https://example.test/book?a=1&b=2)', '[HTTP](http://example.test/)',
      '[Email](mailto:book@example.test)', '[Catalog](ftp://example.test/catalog)',
    ].join(' ')
    const modelText = visitorText + '\nDòng mới\n- Phiên bản 1\n- Phiên bản 2'
    await page.route('**/api/widget/stream?*', (route) => route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: done\ndata: ' + JSON.stringify({
        message: { id: 'markdown-fixture', from: 'coco', at: new Date().toISOString(), text: modelText },
      }) + '\n\n',
    }), { times: 1 })

    await page.goto(base + '/#closed')
    const launcher = page.getByRole('button', { name: 'Hỏi về sách', exact: true })
    await launcher.press('Enter')
    const dialog = page.getByRole('dialog')
    const input = dialog.getByRole('textbox', { name: 'Tin nhắn' })
    await input.waitFor()
    assert.equal(await shadowActive(page), 'input')

    await input.fill(visitorText)
    await input.press('Enter')
    for (const sender of ['me', 'them']) {
      const bubble = dialog.locator('.bubble.' + sender).filter({ hasText: literal })
      await bubble.waitFor()
      const elements = await bubble.locator('*').evaluateAll((nodes) => nodes.map((node) => ({
        tag: node.localName,
        attributes: node.getAttributeNames().sort(),
        href: node.getAttribute('href'),
        target: node.getAttribute('target'),
        rel: node.getAttribute('rel'),
      })))
      const inlineTags = ['strong', 'em', 'code', 'a', 'a', 'a']
      assert.deepEqual(elements.map(({ tag }) => tag), sender === 'me'
        ? ['p', ...inlineTags]
        : ['p', ...inlineTags, 'br', 'ul', 'li', 'li'])
      for (const element of elements) {
        assert.deepEqual(element.attributes, element.tag === 'a' ? ['href', 'rel', 'target'] : [])
        if (element.tag === 'a') {
          assert.ok(['http:', 'https:', 'mailto:'].includes(new URL(element.href).protocol))
          assert.equal(element.target, '_blank')
          assert.equal(element.rel, 'noopener noreferrer nofollow')
        }
      }
      assert.equal(await bubble.getByRole('link', { name: 'Web' }).getAttribute('href'), 'https://example.test/book?a=1&b=2')
      assert.match(await bubble.textContent(), /&lt;em&gt;/)
      assert.match(await bubble.textContent(), /Catalog/)
    }
    check(width + ' px visitor and model bubbles render inert markup as text and restrict elements, attributes and link protocols')

    await input.fill('Please retry')
    await input.press('Enter')
    const retry = dialog.getByRole('button', { name: 'Gửi lại' })
    await retry.waitFor()
    const banner = dialog.locator('.banner')
    await context.setOffline(true)
    await banner.waitFor()
    await context.setOffline(false)
    await banner.waitFor({ state: 'hidden' })
    await retry.press('Enter')
    await retry.waitFor({ state: 'hidden' })
    await dialog.getByRole('link', { name: 'trang đặt sách ↗' }).waitFor()
    assert.equal(await dialog.getByText('Please retry', { exact: true }).count(), 1)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await shadowActive(page), 'launch')
    assert.deepEqual(pageErrors, [])
    check(width + ' px keyboard open/send/retry/close, offline recovery, no overflow or page errors')
    await context.close()
  }

  console.log('\n' + checks.length + ' browser checks passed')
} finally {
  await browser.close()
}
