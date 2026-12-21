"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { Tone } from "@/lib/data/website-agents"

/** The design's pill tones (docs/design/website-agent). */
export const TONE: Record<Tone, string> = {
  ok: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning",
  bad: "bg-danger-soft text-destructive",
  info: "bg-primary-soft text-primary",
  plain: "bg-muted text-muted-foreground",
}

export function Pill({ tone = "plain", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap", TONE[tone], className)}>{children}</span>
}

/** A white surface card: 1px border, 12px radius, 16px padding, 10px gap. */
export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("flex min-w-0 flex-col gap-2.5 rounded-xl border bg-card p-4", className)}>{children}</section>
}

export function CardTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h2 className={cn("m-0 text-[15px] font-semibold", className)}>{children}</h2>
}

export function Sub({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("m-0 text-[13px] text-muted-foreground", className)}>{children}</p>
}

/** Uppercase section label ("1 · Start from"). */
export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("text-[12px] font-semibold tracking-[0.04em] text-faint uppercase", className)}>{children}</span>
}

type BtnProps = React.ComponentPropsWithRef<"button"> & { variant?: "primary" | "secondary" }

/** The design's .btn (blue) and .btn2 (white, 1px border). */
export function Btn({ variant = "primary", className, ...props }: BtnProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13.5px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" ? "bg-primary text-white hover:bg-primary-hover" : "border border-border bg-card text-foreground hover:border-border-strong",
        className,
      )}
      {...props}
    />
  )
}

/** A small outline chip used for filters and facts. */
export function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-lg border border-border bg-card px-2.5 py-1 text-[12.5px] text-foreground", className)}>{children}</span>
}

/** A text input styled like the design. */
export function TextInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("h-8 min-w-0 rounded-[10px] border border-border-strong bg-card px-2.5 text-[13px] text-foreground outline-none placeholder:text-faint focus:border-primary", className)} {...props} />
}
