// Links on the owner's website open the chat: the links saved in Website ›
// Look, else #chat and #<assistant name>. Runs the real loader against a small
// fake page and clicks a fake link, so no browser is needed.

import { readFileSync } from "node:fs"
import vm from "node:vm"
import { describe, expect, it } from "vitest"

const loader = readFileSync(new URL("./loader.js", import.meta.url), "utf8")

type Fake = {
  tag: string
  dataset: Record<string, string>
  children: Fake[]
  parentElement?: Fake
  querySelector: (selector: string) => Fake
  [key: string]: unknown
}

/** Just enough of an element for the loader and the appearance script. */
function element(tag: string, parts: Map<string, Fake> = new Map()): Fake {
  const el: Fake = {
    tag,
    dataset: {},
    children: [],
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    isConnected: true,
    setAttribute() {},
    removeAttribute() {},
    remove() {},
    contains: () => false,
    focus() {},
    addEventListener() {},
    attachShadow: () => element("#shadow"),
    getRootNode: () => ({ appendChild: (child: Fake) => queueMicrotask(() => (child.onload as (() => void) | undefined)?.()), host: { lang: "en" } }),
    replaceChildren: (...children: Fake[]) => { el.children = children },
    appendChild: (child: Fake) => { el.children.push(child) },
    querySelector: (selector: string): Fake => {
      if (!parts.has(selector)) parts.set(selector, element(selector))
      const part = parts.get(selector)!
      // The launcher sits in the dock (the appearance script reads its parent).
      if (selector === ".launch") part.parentElement = el.querySelector(".dock")
      return part
    },
  }
  return el
}

type Ctx = { ask: () => string }

/** Loads the widget with this /api/widget answer at this page hash; returns a link clicker. */
async function embed(config: Record<string, unknown>, hash = "") {
  const script = element("script")
  script.src = "https://app.example/widget.js"
  script.dataset.rrWidget = "site-key"
  let click: ((event: unknown) => void) | undefined
  const chats: Ctx[] = []
  const sandbox: Record<string, unknown> = {
    URL, URLSearchParams, setTimeout, clearTimeout, queueMicrotask, console,
    location: { href: "https://shop.example/" + hash, origin: "https://shop.example", host: "shop.example", pathname: "/", hash },
    addEventListener() {},
    localStorage: { getItem: () => null, setItem() {} },
    crypto: { getRandomValues: (bytes: Uint8Array) => bytes },
    CSS: { escape: (value: string) => value },
    Element: { prototype: { attachShadow() {} } },
    matchMedia: () => ({ matches: false }),
    scrollY: 0,
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, visitorToken: "token", proactiveDelayMs: 0, ...config }) }),
  }
  const document = {
    currentScript: script,
    documentElement: { lang: "en", appendChild() {} },
    querySelector: () => null,
    addEventListener: (type: string, listener: (event: unknown) => void) => { if (type === "click") click = listener },
    createElement: (tag: string) => {
      const el = element(tag)
      if (tag === "div") el.attachShadow = () => element("#shadow")
      return el
    },
    head: {
      // The chat bundle is asked for: keep what the loader hands it.
      appendChild: (asset: Fake) => {
        if (String(asset.src).endsWith("/dist/rr-widget-chat.js")) chats.push(asset.rrWidget as Ctx)
        else queueMicrotask(() => (asset.onload as () => void)())
      },
    },
  }
  sandbox.document = document
  sandbox.window = sandbox
  vm.runInContext(loader, vm.createContext(sandbox))
  await new Promise((resolve) => setTimeout(resolve, 20))
  const linkTo = async (href: string) => {
    const url = new URL(href, "https://shop.example/")
    let prevented = false
    click!({ target: { closest: () => ({ host: url.host, pathname: url.pathname, hash: url.hash }) }, preventDefault: () => { prevented = true } })
    await new Promise((resolve) => setTimeout(resolve, 10))
    return prevented
  }
  return { linkTo, chats }
}

describe("chat links", () => {
  it("opens on #chat and #<assistant name> by default, with the question in the link", async () => {
    const page = await embed({ name: "WorkOptional Consultant" })
    expect(await page.linkTo("#pricing")).toBe(false)
    expect(page.chats).toHaveLength(0)
    expect(await page.linkTo("#workoptional-consultant?ask=Hi%20there")).toBe(true)
    expect(page.chats).toHaveLength(1)
    expect(page.chats[0]!.ask()).toBe("Hi there")
    expect(page.chats[0]!.ask()).toBe("")
  })

  it("uses only the owner's links, each with its own first question", async () => {
    const page = await embed({ name: "iki", chatLinks: [{ hash: "agent-map", ask: "What is the agent map?" }] })
    expect(await page.linkTo("#chat")).toBe(false)
    expect(await page.linkTo("#iki")).toBe(false)
    expect(await page.linkTo("/#agent-map")).toBe(true)
    expect(page.chats[0]!.ask()).toBe("What is the agent map?")
  })

  it("opens nothing from a link when the owner removed them all, or on another page", async () => {
    const off = await embed({ name: "iki", chatLinks: [] })
    expect(await off.linkTo("#chat")).toBe(false)
    const other = await embed({ name: "iki" })
    expect(await other.linkTo("/about#iki")).toBe(false)
  })

  it("opens at load when the page address has the link", async () => {
    const page = await embed({ name: "iki", chatLinks: [{ hash: "agent-map", ask: "What is the agent map?" }] }, "#agent-map")
    expect(page.chats).toHaveLength(1)
    expect(page.chats[0]!.ask()).toBe("What is the agent map?")
  })
})
