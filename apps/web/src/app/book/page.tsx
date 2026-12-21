import type { Metadata } from "next"
import { ArrowRightIcon, CheckIcon, ShieldCheckIcon } from "lucide-react"
import { privatePageMetadata } from "@/lib/product-seo"

export const metadata: Metadata = privatePageMetadata(
  "Get Chapter 1 Free · WorkOptional",
  "Leave your email and get the first chapter of The Ten Commandments of Investing, free.",
)

// Fallback capture page. The real sign-up form lives on the WorkOptional
// sandbox site (https://sandbox.digiex.ai/workoptional/workoptional-page),
// which loads /rr-signup.js; this page uses the same script and the same
// POST /api/leads endpoint, so the sandbox and the demo app behave identically.
export default function BookPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,var(--primary-soft),transparent_70%)]"
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-foreground text-[13px] font-bold text-background">
            WO
          </span>
          <span className="text-[14px] font-semibold">WorkOptional</span>
          <span className="ml-auto hidden text-[12.5px] text-muted-foreground sm:block">
            The Ten Commandments of Investing
          </span>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <section className="max-w-xl">
            <p className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
              <span className="size-1.5 rounded-full bg-success" />
              Free chapter, no card
            </p>
            <h1 className="mt-5 font-serif text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
              The rules that keep your first 100 million safe.
            </h1>
            <p className="mt-4 text-[15.5px] leading-7 text-muted-foreground">
              Chapter 1 of <em>The Ten Commandments of Investing</em> explains why most first-time
              investors lose money — and the three-year rule that stops it. Leave your email and we
              will send it now.
            </p>
            <ul className="mt-6 flex flex-col gap-2.5 text-[14px] text-foreground/90">
              {[
                "Chapter 1 as a PDF, straight to your inbox",
                "One calm email a week from the author, no stock tips",
                "Unsubscribe in one click, any time",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="w-full max-w-md justify-self-end rounded-2xl border bg-card p-5 shadow-[0_18px_50px_rgba(16,24,40,0.10)] sm:p-7">
            <div data-rr-signup-body>
              <h2 className="text-xl font-semibold">Send me chapter 1</h2>
              <p className="mt-1 text-[13.5px] text-muted-foreground">
                Takes ten seconds. We only use your email for the book list.
              </p>

              <form data-rr-signup className="mt-5 flex flex-col gap-4" noValidate>
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                  <span>
                    Name <span className="font-normal text-faint">(optional)</span>
                  </span>
                  <input
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="Your name"
                    className="h-10 rounded-lg border bg-background px-3 text-[14px] font-normal outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    className="h-10 rounded-lg border bg-background px-3 text-[14px] font-normal outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>

                <label className="flex items-start gap-2.5 rounded-lg bg-muted/70 p-3 text-[12.5px] leading-5 text-muted-foreground">
                  <input
                    name="consent"
                    type="checkbox"
                    required
                    className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                  />
                  <span>
                    Email me chapter 1 and occasional notes about the book. I can unsubscribe at any
                    time.
                  </span>
                </label>

                <button
                  type="submit"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)]"
                >
                  Get chapter 1 free
                  <ArrowRightIcon className="size-4" />
                </button>

                <p data-rr-error role="alert" className="text-[13px] text-destructive" />

                <p className="flex items-center justify-center gap-1.5 text-[11.5px] text-faint">
                  <ShieldCheckIcon className="size-3.5" />
                  Consent is stored with your sign-up. No spam, ever.
                </p>
              </form>
            </div>

            <div data-rr-thanks hidden role="status" className="py-6 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-success-soft text-success">
                <CheckIcon className="size-6" />
              </span>
              <h2 className="mt-4 text-xl font-semibold">You&apos;re on the list</h2>
              <p className="mx-auto mt-2 max-w-xs text-[13.5px] leading-6 text-muted-foreground">
                Chapter 1 is on its way to your inbox. If it is not there in a minute, check spam
                and move it to your inbox.
              </p>
            </div>
          </section>
        </div>

        <footer className="flex flex-col gap-1 border-t pt-4 text-[12px] text-faint sm:flex-row sm:items-center">
          <span>WorkOptional · a book launch demo by Revenues Rocket</span>
          <span className="sm:ml-auto">
            Questions? <span className="text-muted-foreground">hello@workoptional.ai</span>
          </span>
        </footer>
      </div>
      {/* The same embeddable script the sandbox page uses. */}
      <script src="/rr-signup.js" defer />
    </main>
  )
}
