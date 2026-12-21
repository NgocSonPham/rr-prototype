import Image from "next/image"
import Link from "next/link"
import { brand, faq, product, productMetadata, productSchema } from "../../lib/product-seo"

export const metadata = productMetadata(true)

export default function WebsiteAssistantsPage() {
  return (
    <main className="min-h-screen bg-white text-[#191419]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema()).replace(/</g, "\\u003c") }} />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-10">
        <a href="/" aria-label={`${brand} home`} className="w-[51%] max-w-[219px]">
          <Image src="/revenuesrocket.svg" width={219} height={32} alt={brand} className="w-full" />
        </a>
        <nav aria-label="Primary" className="flex items-center gap-4 text-sm font-medium">
          <a href="/" className="hidden text-[#594e53] hover:text-[#191419] sm:inline">
            Overview
          </a>
          <a href="/brand-kit" className="hidden text-[#594e53] hover:text-[#191419] sm:inline">
            Brand kit
          </a>
          <Link href="/sign-in" prefetch={false} className="rounded-full bg-[#191419] px-5 py-3 font-semibold text-white hover:bg-[#ae1022] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#b30c20]">
            Sign in
          </Link>
        </nav>
      </header>
      <section aria-labelledby="product" className="bg-[#d51027] text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 sm:px-10 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:py-24">
          <div>
            <h1 id="product" className="text-[clamp(2.6rem,7vw,5.25rem)] leading-[1.04] font-bold tracking-[-0.055em]">{product}</h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed">
              Give visitors answers from the information your team approves. Test replies before you publish and let visitors choose when to ask for follow-up.
            </p>
          </div>
          <figure className="flex max-w-lg flex-col gap-3 text-base leading-relaxed">
            <figcaption className="mb-1 text-sm font-semibold">Example conversation</figcaption>
            <p className="self-end rounded-3xl rounded-br-md bg-[#24181d] px-6 py-4">
              <span className="sr-only">Visitor asks </span>Can I bring a friend to the workshop?
            </p>
            <p className="mr-5 rounded-3xl rounded-bl-md bg-white px-6 py-5 text-[#24181d] shadow-lg">
              <span className="sr-only">Assistant replies </span>Yes, each ticket covers two people. Just add your friend’s name when you register.
            </p>
          </figure>
        </div>
      </section>
      <section aria-labelledby="faq" className="mx-auto grid max-w-6xl items-start gap-8 px-5 py-14 sm:px-10 lg:grid-cols-[1fr_2fr] lg:gap-16 lg:py-20">
        <h2 id="faq" className="text-3xl leading-tight font-semibold tracking-tight">Frequently asked questions</h2>
        <div className="divide-y divide-[#e4dce0]">
          {faq.map(([question, answer]) => (
            <div key={question} className="py-6 first:pt-0">
              <h3 className="text-lg font-semibold">{question}</h3>
              <p className="mt-2 text-base leading-relaxed text-[#594e53]">{answer}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
