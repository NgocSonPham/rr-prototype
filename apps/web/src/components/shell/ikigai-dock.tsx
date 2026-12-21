"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Sheet, SheetContent, SheetTitle } from "../ui/sheet"
import { Portrait } from "../assistant/portrait"

const widthKey = "wo.ikigai.width"
const defaultWidth = 360
const clamp = (width: number) => Math.max(300, Math.min(560, width))

export function IkigaiDock({desktop, panel, onOpen}: {
  desktop: boolean
  panel: (collapse:()=>void,open:boolean)=>ReactNode
  onOpen?: ()=>void
}) {
  const [open, setOpen] = useState(false)
  const [width, setWidth] = useState(defaultWidth)
  const start = useRef<{x:number; width:number} | null>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const onOpenRef = useRef(onOpen)

  useEffect(() => {
    onOpenRef.current = onOpen
  }, [onOpen])

  const wasOpen=useRef(false)
  useEffect(()=>{
    if(!wasOpen.current && open)onOpenRef.current?.()
    if(wasOpen.current && !open)launcher.current?.focus({preventScroll:true})
    wasOpen.current=open
  },[open])

  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try {
        const stored=Number(localStorage.getItem(widthKey))
        if(stored)setWidth(clamp(stored))
      } catch { /* Default width */ }
    })
    function shortcut(event:KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "j") return
      if (document.querySelector('[data-testid="post-editor"]')) return
      event.preventDefault()
      setOpen(value=>!value)
    }
    window.addEventListener("keydown", shortcut)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener("keydown", shortcut)
    }
  },[])

  function close() {
    setOpen(false)
  }
  function persist(next:number) {
    setWidth(clamp(next))
    try { localStorage.setItem(widthKey,String(clamp(next))) } catch { /* Keep the session width */ }
  }
  return <>
    {!open && <button ref={launcher} type="button" aria-label="Open Ikigai" title="Open Ikigai (⌘J)"
      data-testid="ikigai-toggle" onClick={()=>setOpen(true)}
      className="fixed right-4 bottom-4 z-30 grid size-12 place-items-center rounded-full border border-rose-200 bg-white p-1 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-zinc-400">
      <Portrait/>
    </button>}
    {desktop ? (
      <aside hidden={!open} data-testid="pin-floating-root" style={{width}} className="relative h-full min-h-0 shrink-0 border-l bg-background">
        <div role="separator" tabIndex={0} aria-label="Resize Ikigai" aria-orientation="vertical"
          aria-valuenow={width} aria-valuemin={300} aria-valuemax={560} title="Drag to resize · Double-click to reset"
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none select-none hover:bg-zinc-300/60 focus-visible:bg-zinc-300"
          onPointerDown={e=>{
            start.current={x:e.clientX,width}
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e=>{
            if(start.current) setWidth(clamp(start.current.width+start.current.x-e.clientX))
          }}
          onLostPointerCapture={()=>{start.current=null;persist(width)}}
          onDoubleClick={()=>persist(defaultWidth)}
          onKeyDown={e=>{
            if(e.key==="ArrowLeft")persist(width+20)
            if(e.key==="ArrowRight")persist(width-20)
            if(e.key==="Home")persist(defaultWidth)
          }}
        />
        {panel(close,open)}
      </aside>
    ) : (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" showCloseButton={false} className="w-[min(93vw,360px)] gap-0 p-0">
          <SheetTitle className="sr-only">Ikigai</SheetTitle>
          {panel(close,open)}
        </SheetContent>
      </Sheet>
    )}
  </>
}
