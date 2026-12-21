// The configured avatar and launcher are independent of obsolete embed attributes.
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { describe, expect, it } from "vitest"

const loader = readFileSync(new URL("./loader.js", import.meta.url), "utf8")
const look = readFileSync(new URL("../../public/widget-look.js", import.meta.url), "utf8")
const UPLOADED = "data:image/png;base64,iVBORw0KGgo="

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

/** Loads the widget with this /api/widget answer; returns the launcher's picture and the chat's avatar. */
async function embed(config: Record<string, unknown>, preset?: string) {
  const script = element("script")
  script.src = "https://app.example/widget.js"
  script.dataset.rrWidget = "site-key"
  if (preset) script.dataset.rrPreset = preset
  let shadow: Fake | undefined
  let lookContext: { config: { avatarUrl: unknown } } | undefined
  const sandbox: Record<string, unknown> = {
    URL, setTimeout, clearTimeout, queueMicrotask, console,
    location: { href: "https://shop.example/", origin: "https://shop.example", hash: "" },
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
    addEventListener() {},
    createElement: (tag: string) => {
      const el = element(tag)
      if (tag === "div") el.attachShadow = () => (shadow = element("#shadow"))
      return el
    },
    head: {
      // The loader adds the appearance script; run it here as the browser would.
      appendChild: (asset: Fake) => {
        if (!String(asset.src).endsWith("/widget-look.js")) return
        lookContext = asset.rrWidget as typeof lookContext
        document.currentScript = asset
        vm.runInContext(look, context)
        queueMicrotask(() => (asset.onload as () => void)())
      },
    },
  }
  sandbox.document = document
  sandbox.window = sandbox
  const context = vm.createContext(sandbox)
  vm.runInContext(loader, context)
  await new Promise((resolve) => setTimeout(resolve, 20))
  const orb = shadow!.querySelector(".launch").querySelector(".orb")
  return { launcher: (orb.children[0] as Fake | undefined)?.src, chat: lookContext?.config.avatarUrl }
}

describe("widget avatar", () => {
  it("uses the saved picture even when a legacy preset is present", async () => {
    const https = "https://cdn.example/coco.png"
    expect(await embed({ avatarUrl: https }, "workoptional-iki-v1")).toEqual({ launcher: https, chat: https })
    expect(await embed({ avatarUrl: UPLOADED, preset: "workoptional-iki-v1" })).toEqual({ launcher: UPLOADED, chat: UPLOADED })
  })

  it("never supplies an identity-specific fallback when the picture is missing or invalid", async () => {
    expect(await embed({ avatarUrl: null }, "workoptional-iki-v1")).toEqual({ launcher: undefined, chat: undefined })
    expect(await embed({ avatarUrl: "data:text/plain;base64,cGxhaW4=" }, "workoptional-iki-v1")).toEqual({ launcher: undefined, chat: null })
  })

  it("still gives the standard look its uploaded picture, on the chat button too", async () => {
    expect(await embed({ avatarUrl: UPLOADED })).toEqual({ launcher: UPLOADED, chat: UPLOADED })
    const https = "https://cdn.example/coco.png"
    expect(await embed({ avatarUrl: https })).toEqual({ launcher: https, chat: https })
  })

  it("keeps a chosen launcher icon over the picture, and the plain icon without a picture", async () => {
    expect((await embed({ avatarUrl: UPLOADED, launcherIcon: "💬" })).launcher).toBeUndefined()
    expect((await embed({ avatarUrl: null })).launcher).toBeUndefined()
  })
})
