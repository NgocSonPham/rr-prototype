"use client"

import * as React from "react"

// Width of the window, or of an element when a ref is passed. 1440 before mount (static export).
export function useWindowWidth() {
  const [w, setW] = React.useState(1440)
  React.useEffect(() => {
    const on = () => setW(window.innerWidth)
    on()
    window.addEventListener("resize", on)
    return () => window.removeEventListener("resize", on)
  }, [])
  return w
}

export function useElementWidth<T extends HTMLElement>() {
  const ref = React.useRef<T>(null)
  const [w, setW] = React.useState(1200)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}
