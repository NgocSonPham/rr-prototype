"use client"

// Building blocks of the sign-in screens: one calm white card on the app
// background, 44px targets, plain-English messages.

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { AlertCircleIcon, ArrowLeftIcon, CheckCircle2Icon, EyeIcon, EyeOffIcon, InfoIcon, Loader2Icon } from "lucide-react"
import { cn } from "@/lib/utils"
import { OAUTH_PROVIDERS, PASSWORD_MIN, PASSWORD_PROBLEM_TEXT, PROVIDER_LABEL, passwordProblems, type OAuthProvider } from "@/lib/auth-rules"

export function AuthCard({ title, description, children, footer, icon }: {
  title: string
  description?: React.ReactNode
  children?: React.ReactNode
  footer?: React.ReactNode
  icon?: React.ReactNode
}) {
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-4 py-10 sm:px-6">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[28rem] w-[44rem] max-w-[150vw] -translate-x-1/2 rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute -right-32 bottom-[-10rem] size-80 rounded-full bg-[#c58b5a]/10 blur-3xl" />
      </div>

      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex justify-center sm:mb-7">
          <a
            href="/"
            aria-label="Back to RevenuesRocket.ai home"
            className="group inline-flex flex-col items-center gap-3 rounded-xl px-3 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <Image
              src="/brand-kit/files/horizontal-light.svg"
              loading="eager" width={208}
              height={30}
              alt="RevenuesRocket.ai"
              unoptimized
              className="h-auto w-[208px] max-w-full"
            />
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground transition-colors group-hover:text-foreground">
              <ArrowLeftIcon className="size-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden />
              Back to home
            </span>
          </a>
        </div>

        <section className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-8 shadow-[0_1px_2px_rgba(68,48,35,0.04),0_24px_60px_-32px_rgba(68,48,35,0.28)] sm:px-9 sm:py-10">
          <div aria-hidden className="absolute inset-x-10 top-0 h-px bg-brand/50" />
          {icon && <div className="mb-5 flex justify-center">{icon}</div>}
          <h1 className={cn("text-[24px] leading-tight font-semibold tracking-[-0.025em] text-foreground sm:text-[26px]", icon && "text-center")}>{title}</h1>
          {description && <p className={cn("mt-2.5 text-[14px] leading-relaxed text-muted-foreground", icon && "text-center")}>{description}</p>}
          {children && <div className="mt-7">{children}</div>}
        </section>

        {footer && <div className="mt-6 px-2 text-center text-[13.5px] leading-relaxed text-muted-foreground">{footer}</div>}
      </div>
    </main>
  )
}

export { OpeningWorkspace } from "../loading-overlay";

/** A round icon at the top of a status card (check email, done, error). */
export function StatusIcon({ tone, children }: { tone: "blue" | "green" | "red"; children: React.ReactNode }) {
  const tones = { blue: "bg-primary-soft text-primary", green: "bg-success-soft text-success", red: "bg-[#fdecec] text-destructive" }
  return <span className={cn("grid size-12 place-items-center rounded-full [&_svg]:size-6", tones[tone])}>{children}</span>
}

export function Banner({ tone, children }: { tone: "error" | "info" | "success"; children: React.ReactNode }) {
  const Icon = tone === "error" ? AlertCircleIcon : tone === "success" ? CheckCircle2Icon : InfoIcon
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13.5px] leading-snug",
        tone === "error" && "border-[#f5c2c2] bg-[#fdf2f2] text-[#9b1c1c]",
        tone === "info" && "border-[#c9daf8] bg-primary-soft text-[#1e40af]",
        tone === "success" && "border-[#b7e4cb] bg-success-soft text-success",
      )}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function Field({ id, label, hint, error, children, aside }: { id: string; label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13.5px] font-medium">{label}</label>
        {aside}
      </div>
      {children}
      {error ? <p id={`${id}-error`} className="text-[12.5px] text-destructive">{error}</p> : hint ? <p id={`${id}-hint`} className="text-[12.5px] text-faint">{hint}</p> : null}
    </div>
  )
}

export const inputClass =
  "h-11 w-full rounded-lg border border-border-strong bg-card px-3 text-[14.5px] outline-none transition-[border-color,box-shadow] placeholder:text-faint focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 aria-invalid:border-destructive disabled:opacity-60"

export function TextInput(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(inputClass, props.className)} />
}

export function PasswordInput({ showRules, email, value, ...props }: React.ComponentProps<"input"> & { showRules?: boolean; email?: string | null; value: string }) {
  const [shown, setShown] = React.useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <input {...props} value={value} type={shown ? "text" : "password"} className={cn(inputClass, "pr-11", props.className)} />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide" : "Show"}
          aria-pressed={shown}
          title={shown ? "Hide what you typed" : "Show what you typed"}
          className="absolute top-0 right-0 grid size-11 place-items-center rounded-r-lg text-faint hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          {shown ? <EyeOffIcon className="size-[18px]" /> : <EyeIcon className="size-[18px]" />}
        </button>
      </div>
      {showRules && <PasswordRules value={value} email={email} />}
    </div>
  )
}

/** Live checklist under a new password. */
export function PasswordRules({ value, email }: { value: string; email?: string | null }) {
  const problems = passwordProblems(value, email)
  const longEnough = value.length >= PASSWORD_MIN
  const extra = problems.filter((p) => p !== "short")
  return (
    <ul className="flex flex-col gap-1 text-[12.5px]" aria-live="polite">
      <li className={cn("flex items-center gap-1.5", longEnough ? "text-success" : "text-faint")}>
        <CheckCircle2Icon className="size-3.5" aria-hidden />
        At least {PASSWORD_MIN} characters
      </li>
      {value.length > 0 && extra.map((p) => (
        <li key={p} className="flex items-center gap-1.5 text-destructive">
          <AlertCircleIcon className="size-3.5" aria-hidden />
          {PASSWORD_PROBLEM_TEXT[p]}
        </li>
      ))}
    </ul>
  )
}

export function PrimaryButton({ busy, children, className, ...props }: React.ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={busy || props.disabled}
      aria-busy={busy || undefined}
      className={cn(
        "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[14.5px] font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      {busy && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function SecondaryButton({ busy, children, className, ...props }: React.ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={busy || props.disabled}
      className={cn(
        "inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-border-strong bg-card px-4 text-[14.5px] font-medium transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      {busy && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-medium text-primary underline-offset-4 hover:underline focus-visible:underline">
      {children}
    </Link>
  )
}

export function Divider({ label = "or" }: { label?: string }) {
  return (
    <div className="my-5 flex items-center gap-3 text-[12.5px] text-faint" role="separator">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-[18px]", className)}>
      <path fill="#4285F4" d="M23.5 12.27c0-.82-.07-1.6-.2-2.36H12v4.47h6.45a5.5 5.5 0 0 1-2.4 3.62v3h3.88c2.27-2.1 3.57-5.18 3.57-8.73Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.6H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.4l4-3.11Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4 3.11C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  )
}

export function FacebookMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-[18px]", className)}>
      <path fill="#1877F2" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z" />
      <path fill="#fff" d="m16.67 15.56.53-3.49h-3.33V9.82c0-.96.47-1.89 1.96-1.89h1.51V4.96s-1.37-.24-2.68-.24c-2.74 0-4.53 1.67-4.53 4.69v2.66H7.08v3.49h3.05V24a12.2 12.2 0 0 0 3.74 0v-8.44h2.8Z" />
    </svg>
  )
}

export const PROVIDER_MARK: Record<OAuthProvider, (p: { className?: string }) => React.ReactElement> = {
  google: GoogleMark,
  facebook: FacebookMark,
}

/** "Continue with Google" / "Continue with Facebook". */
export function ProviderButtons({ busy, onPick }: { busy: OAuthProvider | null; onPick: (p: OAuthProvider) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      {OAUTH_PROVIDERS.map((provider) => {
        const Mark = PROVIDER_MARK[provider]
        return (
          <SecondaryButton key={provider} type="button" busy={busy === provider} disabled={!!busy} onClick={() => onPick(provider)}>
            {busy !== provider && <Mark />}
            Continue with {PROVIDER_LABEL[provider]}
          </SecondaryButton>
        )
      })}
    </div>
  )
}

// --- the email the person is waiting on (check-email screen) ------------------------------------

const PENDING_KEY = "rr.auth.pending"
export type PendingKind = "signup" | "reset" | "email-change" | "add-email"
export type Pending = { email: string; kind: PendingKind; sentAt: number }

/** Kept in sessionStorage so the address never goes in the URL. */
export function rememberPending(p: Pending) {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(p))
  } catch {
    // private mode: the screen falls back to "your inbox"
  }
}

export function readPending(): Pending | null {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) ?? "null") as Partial<Pending> | null
    if (!raw || typeof raw.email !== "string") return null
    const kind: PendingKind = raw.kind === "reset" || raw.kind === "email-change" || raw.kind === "add-email" ? raw.kind : "signup"
    return { email: raw.email, kind, sentAt: typeof raw.sentAt === "number" ? raw.sentAt : 0 }
  } catch {
    return null
  }
}

/** The raw `?next=` of the current page; pass it through `afterLogin()`. */
export function currentNext(): string | null {
  return new URLSearchParams(window.location.search).get("next")
}
