"use client"

import { Monitor, Tablet, Smartphone } from "lucide-react"
import type { ReactNode } from "react"

const devices = {
  Desktop: { icon: Monitor, width: 760 },
  Tablet: { icon: Tablet, width: 540 },
  Mobile: { icon: Smartphone, width: 390 },
}
export type PreviewDevice = keyof typeof devices

export function PreviewSwitcher({ device, onChange }: { device: PreviewDevice; onChange: (device: PreviewDevice) => void }) {
  return <div role="group" aria-label="Preview device" className="inline-flex shrink-0 gap-0.5 rounded-xl bg-zinc-100 p-1">
    {(Object.keys(devices) as PreviewDevice[]).map(name => {
      const Icon = devices[name].icon
      return <button type="button" key={name} aria-label={name} title={name} aria-pressed={device===name}
        className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-zinc-500 outline-none transition-colors hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-300 aria-pressed:bg-white aria-pressed:text-zinc-950 aria-pressed:shadow-sm"
        onClick={()=>onChange(name)}>
        <Icon size={15}/><span className="hidden md:inline">{name}</span>
      </button>
    })}
  </div>
}

export function PreviewFrame({device,children}:{device:PreviewDevice;children:ReactNode}) {
  return <div className="bg-zinc-100/75 p-3 sm:p-5 [&_img]:object-contain">
    <div data-testid="post-preview-frame" style={{maxWidth:devices[device].width}}
      className={"mx-auto w-full overflow-hidden bg-white shadow-sm motion-safe:transition-[max-width] "+(device==="Mobile"?"rounded-[28px] border-4 border-zinc-800":"rounded-xl border border-zinc-200/80")}>
      {children}
    </div>
  </div>
}
