import Image from "next/image"
import { Check } from "lucide-react"
import { AccountDropdown } from "../shell/dashboard-frame"

const steps = ["Company", "Brand Kit", "Brand Book", "Meet Your Team"]

export function OnboardingHeader({step,company,href}: {step:1|2|3|4;company?:string;href?:string}) {
  return <header data-testid="onboarding-header" className="sticky top-0 z-30 grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-zinc-200 bg-white/95 px-3 font-[RRGeist] tracking-normal backdrop-blur sm:px-5 lg:px-8">
    <a href={href} aria-label="RevenuesRocket.ai" className="block w-7 overflow-hidden lg:w-[162px]">
      <Image src="/brand-kit/files/horizontal-light.svg" width={162} height={24} alt="RevenuesRocket.ai" loading="eager" unoptimized className="block h-6 w-[162px] max-w-none"/>
    </a>
    <ol aria-label="Onboarding progress" className="flex items-center text-[12px] font-medium sm:text-[13px]">
      {steps.map((label,index)=>{
        const current=index+1===step
        const done=index+1<step
        return <li key={label} className="flex items-center" aria-current={current?"step":undefined}>
          {index>0 && <span aria-hidden="true" className="mx-2 h-px w-4 bg-zinc-200 sm:mx-3 lg:w-6"/>}
          <span className="relative flex items-center gap-1.5">
            <span className={"grid size-6 place-items-center rounded-full text-xs "+(current?"bg-[#d51027] text-white":done?"bg-emerald-50 text-emerald-700":"bg-zinc-100 text-zinc-500")}>
              {done ? <Check size={14} strokeWidth={2.5} aria-label="Completed"/> : index+1}
            </span>
            <span className={(current?"text-[#bc1023]":"text-zinc-600") + " max-sm:absolute max-sm:left-1/2 max-sm:top-full max-sm:mt-0.5 max-sm:-translate-x-1/2 max-sm:whitespace-nowrap max-sm:text-[10px]"+(!current?" max-sm:sr-only":"")}>{label}</span>
          </span>
        </li>
      })}
    </ol>
    <div className="flex min-w-0 items-center justify-end gap-3">
      {company && <span title={company} className="hidden min-w-0 items-center gap-2 rounded-full border bg-zinc-50 px-3 py-1.5 text-xs xl:flex">
        <span className="text-zinc-500">Company /</span><bdi className="max-w-40 truncate font-semibold">{company}</bdi>
      </span>}
      <AccountDropdown/>
    </div>
  </header>
}
