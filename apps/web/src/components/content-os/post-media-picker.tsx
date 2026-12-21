"use client"

import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "../ui/dropdown-menu"
import { useRef, useState } from "react"
import { Images, Plus, Upload, X } from "lucide-react"
import { DEMO_BRAND_ASSETS } from "@/lib/content-os"
import { AssetImg } from "./shared"

export function PostMediaPicker({urls,disabled,onChange,prompt,upload}:{upload?:(files:File[])=>void;prompt?:boolean;urls:string[];disabled:boolean;onChange:(urls:string[])=>void}) {
  const local=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const [uploads,setUploads]=useState<{url:string;name:string}[]>([])
  const [selection,setSelection]=useState<string[]>([])
  function open(){
    setSelection(urls)
    dialog.current?.showModal()
  }
  return <div className="flex flex-wrap items-center gap-2">

      <input hidden ref={local} type="file" multiple accept={upload?undefined:"image/*"} onChange={event=>{
        const files=Array.from(event.target.files??[])
        const images=files.filter(f=>f.type.startsWith("image/"))
        if(images.length)onChange([...urls,...images.map(file=>URL.createObjectURL(file))])
        const documents=files.filter(f=>!images.includes(f))
        if(documents.length) upload?.(documents)
        event.target.value=""
      }}/>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" disabled={disabled} aria-label={prompt?"Add files":"Add image"} className={prompt?"rr-chat-tool-btn add-files":"inline-flex items-center gap-1 rounded-full border bg-white px-3 py-1.5 text-xs font-medium shadow-xs hover:bg-zinc-50"}><Plus size={16}/>{!prompt && "Add image"}</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top">
          <DropdownMenuItem onSelect={()=>local.current?.click()}><Upload size={15}/>{prompt?"Upload file":"Upload from computer"}</DropdownMenuItem>
          <DropdownMenuItem onSelect={()=>requestAnimationFrame(open)}><Images size={15}/>Choose from Brand Assets</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    <dialog ref={dialog} aria-label="Brand Assets" className="m-auto w-[min(94vw,740px)] rounded-2xl bg-white shadow-xl backdrop:bg-black/40">
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center gap-3 border-b p-4">
          <h2 className="flex-1 text-base font-semibold">Brand Assets</h2>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium focus-within:ring-2 focus-within:ring-zinc-300">
            <Upload size={14}/>Upload
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="sr-only" onChange={e=>{
              const added=Array.from(e.target.files??[]).filter(f=>/^image\/(png|jpeg|webp|gif)$/.test(f.type)).map(f=>({url:URL.createObjectURL(f),name:f.name}))
              setUploads(prev=>[...added,...prev])
              setSelection(prev=>[...prev,...added.map(a=>a.url)])
              e.target.value=""
            }}/>
          </label>
          <button onClick={()=>dialog.current?.close()} aria-label="Close assets"><X size={18}/></button>
        </header>
        <div className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-4">
          {[...uploads,...DEMO_BRAND_ASSETS].map(({url,name})=>{
            const order=selection.indexOf(url)
            return <button key={url} aria-label={name} aria-pressed={order>=0}
              className="relative min-w-0 rounded-xl border p-1 text-left aria-pressed:border-primary"
              onClick={()=>setSelection(order>=0?selection.filter(x=>x!==url):[...selection,url])}>
              <AssetImg src={url} alt="" className="aspect-square w-full rounded-lg object-cover"/>
              <span className="block truncate p-1 text-xs">{name}</span>
              {order>=0 && <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-primary text-xs font-semibold text-white">{order+1}</span>}
            </button>
          })}
        </div>
        <footer className="flex items-center justify-between gap-2 border-t p-4 text-xs">
          <span>{selection.length} selected · Uploads last until reload</span>
          <button className="shrink-0 rounded-lg bg-primary px-4 py-2 font-semibold text-white" onClick={()=>{
            if (selection.join("|")!==urls.join("|")) onChange(selection)
            dialog.current?.close()
          }}>Use images</button>
        </footer>
      </div>
    </dialog>
  </div>
}
