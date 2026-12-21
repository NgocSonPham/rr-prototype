"use client"

import * as React from "react"
import { CheckIcon, CopyIcon, CornerUpLeftIcon, MoreHorizontalIcon, SmilePlusIcon, Trash2Icon, XIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { AgentId, agent } from "@/lib/mock"
import { AgentAvatar, agentLabel } from "@/components/agent"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export const REACTIONS = ["👍", "❤️", "🎉", "👀", "✅", "🙏"]

export type ReplyRef = { id: string; who: AgentId | "you"; text: string }

/** Lane tick to a clock time. The demo campaign day starts at 09:00. */
export function laneTime(t: number) {
  const m = 9 * 60 + Math.round(t * 3)
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

export function jumpTo(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-msg="${id}"]`)
  if (!el) return
  el.scrollIntoView({ behavior: "smooth", block: "center" })
  el.classList.add("rr-flash")
  window.setTimeout(() => el.classList.remove("rr-flash"), 1400)
}

function ToolBtn({ label, onClick, children, active }: { label: string; onClick?: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} onClick={onClick} className={cn("grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground", active && "bg-accent text-foreground")}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  )
}

/** The hover toolbar: react, reply, copy, more (delete). Same set as Claude's message actions. */
function MessageActions({ id, text, onReply, onOpenChange, align }: { id: string; text: string; onReply?: () => void; onOpenChange: (o: boolean) => void; align: "left" | "right" }) {
  const { toggleReaction, setDeleted, reactions } = useStore()
  const [copied, setCopied] = React.useState(false)
  const [emoji, setEmoji] = React.useState(false)
  const [more, setMore] = React.useState(false)
  React.useEffect(() => onOpenChange(emoji || more), [emoji, more, onOpenChange])
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch { /* clipboard may be blocked in the preview */ }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }
  const mine = reactions[id] ?? []
  return (
    <div className="flex items-center gap-0.5 rounded-lg border bg-card p-0.5 shadow-sm">
      <Popover open={emoji} onOpenChange={setEmoji}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Add reaction" className={cn("grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground", emoji && "bg-accent text-foreground")}>
                <SmilePlusIcon className="size-4" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">Add reaction</TooltipContent>
        </Tooltip>
        <PopoverContent side="top" align={align === "right" ? "end" : "start"} className="flex w-auto gap-0.5 p-1">
          {REACTIONS.map((e) => (
            <button key={e} type="button" aria-label={`React ${e}`} onClick={() => { toggleReaction(id, e); setEmoji(false) }} className={cn("grid size-8 place-items-center rounded-md text-[18px] hover:bg-accent", mine.includes(e) && "bg-primary-soft")}>
              {e}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      {onReply && <ToolBtn label="Reply" onClick={onReply}><CornerUpLeftIcon className="size-4" /></ToolBtn>}
      <ToolBtn label={copied ? "Copied" : "Copy"} onClick={copy}>{copied ? <CheckIcon className="size-4 text-success" /> : <CopyIcon className="size-4" />}</ToolBtn>
      <DropdownMenu open={more} onOpenChange={setMore}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="More actions" className={cn("grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground", more && "bg-accent text-foreground")}>
                <MoreHorizontalIcon className="size-4" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">More</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align={align === "right" ? "end" : "start"} className="min-w-[168px]">
          {onReply && <DropdownMenuItem onSelect={onReply}><CornerUpLeftIcon />Reply</DropdownMenuItem>}
          <DropdownMenuItem onSelect={copy}><CopyIcon />Copy text</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleted(id, true)}><Trash2Icon />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function Reactions({ id, align }: { id: string; align: "left" | "right" }) {
  const { reactions, toggleReaction } = useStore()
  const list = reactions[id] ?? []
  if (!list.length) return null
  return (
    <div className={cn("mt-1.5 flex flex-wrap gap-1", align === "right" && "justify-end")}>
      {list.map((e) => (
        <button key={e} type="button" onClick={() => toggleReaction(id, e)} aria-label={`Remove reaction ${e}`} className="inline-flex h-6 items-center gap-1 rounded-full border border-primary/30 bg-primary-soft px-2 text-[12px] text-primary hover:border-primary/60">
          <span className="text-[13px] leading-none">{e}</span>1
        </button>
      ))}
    </div>
  )
}

/** Quote shown above a message that replies to another one. Click to jump to the original. */
export function ReplyQuote({ reply, align = "left" }: { reply: ReplyRef; align?: "left" | "right" }) {
  return (
    <button type="button" onClick={() => jumpTo(reply.id)} className={cn("mb-1 flex max-w-[85%] items-center gap-1.5 rounded-md border-l-2 border-border-strong bg-muted/70 py-1 pr-2.5 pl-2 text-left text-[12.5px] text-muted-foreground hover:bg-muted", align === "right" && "self-end")}>
      <CornerUpLeftIcon className="size-3 shrink-0" />
      <AgentAvatar id={reply.who} size={14} />
      <span className="shrink-0 font-medium text-foreground/80">{agentLabel(reply.who)}</span>
      <span className="truncate">{reply.text}</span>
    </button>
  )
}

/** Strip above the composer while replying. */
export function ReplyBanner({ reply, onCancel }: { reply: ReplyRef; onCancel: () => void }) {
  return (
    <div className="mb-1.5 flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-[12.5px] rr-in">
      <CornerUpLeftIcon className="size-3.5 shrink-0 text-primary" />
      <span className="shrink-0 text-muted-foreground">Replying to</span>
      <AgentAvatar id={reply.who} size={16} />
      <span className="shrink-0 font-medium">{agentLabel(reply.who)}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{reply.text}</span>
      <button type="button" aria-label="Cancel reply" onClick={onCancel} className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><XIcon className="size-3.5" /></button>
    </div>
  )
}

function Deleted({ id, align }: { id: string; align: "left" | "right" }) {
  const { setDeleted } = useStore()
  return (
    <div className={cn("flex items-center gap-2 py-1 text-[12.5px] text-faint italic", align === "right" && "justify-end")}>
      <Trash2Icon className="size-3.5" />Message deleted
      <button type="button" onClick={() => setDeleted(id, false)} className="font-medium text-primary not-italic hover:underline">Undo</button>
    </div>
  )
}

/** One message from an agent (Chief or crew): avatar, name, recipient, time, body, reactions, hover actions. */
export function AgentMessage({ id, from, to, time, text, compact, onReply, children }: {
  id: string; from: AgentId; to?: string; time?: string; text: string; compact?: boolean; onReply?: () => void; children: React.ReactNode
}) {
  const { deleted, setAgentSheet } = useStore()
  const [menu, setMenu] = React.useState(false)
  const [tapped, setTapped] = React.useState(false)
  if (deleted[id]) return <div className="pl-11"><Deleted id={id} align="left" /></div>
  const a = agent(from)
  const show = menu || tapped
  return (
    <div
      data-msg={id}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a,textarea,input")) setTapped((v) => !v) }}
      className={cn("group/msg relative -mx-2 flex items-start gap-3 rounded-xl px-2 transition-colors hover:bg-card", compact ? "py-1" : "pt-2.5 pb-2", show && "bg-card")}
    >
      {compact ? (
        <span className="w-8 shrink-0 pt-1 text-right text-[10.5px] text-faint opacity-0 group-hover/msg:opacity-100">{time}</span>
      ) : (
        <button type="button" className="mt-0.5 shrink-0 rounded-full" onClick={() => setAgentSheet(from)} aria-label={`Open ${a.name}`}>
          <span className="block rounded-full" style={{ boxShadow: `0 0 0 2px var(--background), 0 0 0 3.5px ${a.color}` }}>
            <AgentAvatar id={from} size={32} />
          </span>
        </button>
      )}
      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-5">
            <button type="button" onClick={() => setAgentSheet(from)} className="font-semibold text-foreground hover:underline">{a.name}</button>
            <span className="rounded-full px-1.5 py-px text-[11px] font-medium" style={{ background: `color-mix(in srgb, ${a.color} 12%, transparent)`, color: `color-mix(in srgb, ${a.color} 80%, black)` }}>{from === "chief" ? a.kind : a.role}</span>
            {to && <span className="text-faint">→ {to}</span>}
            {time && <span className="text-[12px] text-faint">{time}</span>}
          </div>
        )}
        <div className={cn(!compact && "mt-1")}>{children}</div>
        <Reactions id={id} align="left" />
      </div>
      <div className={cn("absolute -top-3.5 right-2 z-10 opacity-0 transition-opacity group-hover/msg:opacity-100 focus-within:opacity-100", show && "opacity-100")}>
        <MessageActions id={id} text={text} onReply={onReply} onOpenChange={setMenu} align="right" />
      </div>
    </div>
  )
}

/** A message you sent: right-aligned tinted bubble, actions under it on hover (like Claude). */
export function UserMessage({ id, to, time, text, reply, onReply, children }: {
  id: string; to?: string; time?: string; text: string; reply?: ReplyRef; onReply?: () => void; children?: React.ReactNode
}) {
  const { deleted } = useStore()
  const [menu, setMenu] = React.useState(false)
  const [tapped, setTapped] = React.useState(false)
  if (deleted[id]) return <Deleted id={id} align="right" />
  const show = menu || tapped
  return (
    <div data-msg={id} className="group/msg flex flex-col items-end rounded-xl py-1 rr-in" onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a")) setTapped((v) => !v) }}>
      {to && <span className="mb-1 text-[12px] text-faint">You → {to}</span>}
      {reply && <ReplyQuote reply={reply} align="right" />}
      {children}
      <div className="flex w-full items-center justify-end gap-2">
        <div className={cn("flex shrink-0 items-center gap-2 opacity-0 transition-opacity group-hover/msg:opacity-100 focus-within:opacity-100", show && "opacity-100")}>
          {time && <span className="hidden text-[12px] text-faint sm:inline">{time}</span>}
          <MessageActions id={id} text={text} onReply={onReply} onOpenChange={setMenu} align="right" />
        </div>
        <div className="max-w-[85%] min-w-0 rounded-2xl rounded-br-md border border-primary/15 bg-primary-soft px-3.5 py-2 text-[14px] leading-6 break-words whitespace-pre-wrap text-foreground">{text}</div>
      </div>
      <Reactions id={id} align="right" />
    </div>
  )
}
