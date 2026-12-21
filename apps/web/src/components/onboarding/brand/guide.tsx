import { useState } from "react"
import { BookOpen, Heart, Mail, ShoppingBag } from "lucide-react"
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { type PanelProps, palette } from "./adapter"
import { gallery } from "./media"
import { AssetImage, ProjectPoster } from "./visual"
import { posterFont } from "./poster-font"

const chapters = [
  "Positioning",
  "Logo",
  "Colors",
  "Backgrounds",
  "Typography",
  "Voice",
  "Icons",
  "Layout",
  "In practice",
]
export function Guide({ p, update, caption, channel }: PanelProps & { caption: string; channel: string }) {
  const [page, setPage] = useState(0)
  const { logos, images } = gallery(p)
  const colors = palette(p.profile)
  const name = p.profile.name?.value || p.name
  const title = p.direction?.promise || name
  const style = { fontFamily: posterFont(p.font) }
  const [subject, ...body] = caption.split("\n\n")
  const primary = colors[0] || "#222222"
  const logo = logos[0]
  const preference = (key: string, label: string, choices: string[]) => {
    const current = p.direction?.[key]
    return (
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-3 text-sm">{label}</legend>
        {choices.map((choice) => (
          <Button
            key={choice}
            variant={current === choice ? "default" : "outline"}
            aria-pressed={current === choice}
            onClick={() => update({ direction: { ...p.direction, [key]: current === choice ? "" : choice } })}
          >
            {choice}
          </Button>
        ))}
      </fieldset>
    )
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <BookOpen />
          Explore brand guide
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-4xl">
        <header className="pr-8">
          <DialogTitle className="break-words">{name} · Brand guide</DialogTitle>
          <DialogDescription>
            Preview your choices. Close this guide to keep editing or save your kit.
          </DialogDescription>
        </header>
        <div className="grid gap-5 sm:grid-cols-[165px_minmax(0,1fr)]">
          <nav aria-label="Brand guide" className="hidden sm:block">
            {chapters.map((c, i) => (
              <button
                key={c}
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-stone-50 aria-current:bg-stone-100 aria-current:font-semibold"
                aria-current={i === page ? "page" : undefined}
                onClick={() => setPage(i)}
              >
                <span className="mr-3 text-stone-500">0{i + 1}</span>
                {c}
              </button>
            ))}
          </nav>
          <select
            aria-label="Chapter"
            value={page}
            onChange={(e) => setPage(Number(e.target.value))}
            className="rounded-lg border p-3 sm:hidden"
          >
            {chapters.map((c, i) => (
              <option key={c} value={i}>
                0{i + 1} · {c}
              </option>
            ))}
          </select>
          <article
            key={page}
            className="min-w-0 space-y-5 rounded-2xl bg-stone-50 p-5 break-words sm:p-8 motion-safe:animate-in motion-safe:fade-in"
          >
            <h3 className="text-sm font-medium">
              0{page + 1} / {chapters[page]}
            </h3>
            {page === 0 && (
              <>
                <div className="h-1 w-14" style={{ background: primary }} />
                <h4 className="text-4xl leading-tight" style={style}>
                  {title}
                </h4>
                <p>{p.profile.description?.value}</p>
                {p.profile.audience?.value && (
                  <p>
                    <b>For </b>
                    {p.profile.audience.value}
                  </p>
                )}
                <p>{p.direction?.proof}</p>
              </>
            )}
            {(page === 1 || page === 3) && !logo && <p>Add your logo under Assets to see it here.</p>}
            {page === 1 &&
              logos.map((file, i) => (
                <figure key={file.id}>
                  <div className="h-24">
                    <AssetImage file={file} project={p} contain />
                  </div>
                  <figcaption className="mt-2 text-center text-sm">
                    {i === 0 ? "Primary logo" : file.name}
                  </figcaption>
                </figure>
              ))}
            {page === 2 && (
              <>
                {!p.profile.color?.value && <p>Suggested starting color</p>}
                {colors.map((color, i) => (
                  <div key={color} className="flex items-center gap-4">
                    <div className="h-10 w-1/3 rounded-lg border" style={{ background: color }} />
                    {i === 0 ? "Primary" : "Accent " + i} · {color.toUpperCase()}
                  </div>
                ))}
              </>
            )}
            {page === 3 && logo && (
              <>
                <p>Check that your mark stays easy to see on each background.</p>
                {["#fff", "#171717", primary].map((color, i) => (
                  <div key={i} className="h-24 rounded-xl p-4" style={{ background: color }}>
                    <AssetImage file={logo} project={p} contain />
                  </div>
                ))}
              </>
            )}
            {page === 4 && (
              <>
                <p className="text-4xl" style={style}>
                  {title}
                </p>
                <p style={style}>{p.profile.description?.value}</p>
                <label className="grid gap-2">
                  Brand typeface
                  <input
                    className="rounded-md border bg-white p-2"
                    maxLength={80}
                    value={p.font || ""}
                    placeholder="e.g. Georgia"
                    onChange={(e) => update({ font: e.target.value })}
                  />
                </label>
                <small>Preview uses a similar style if the font is unavailable.</small>
              </>
            )}
            {page === 5 && (
              <>
                <p>{p.profile.voice?.value || "Choose a tone under Brand Kit."}</p>
                <blockquote
                  className="border-l-4 pl-4 text-xl whitespace-pre-line"
                  style={{ borderColor: primary }}
                >
                  {caption}
                </blockquote>
                {p.profile.avoid?.value && <p>Words and claims to avoid · {p.profile.avoid.value}</p>}
              </>
            )}
            {page === 6 && (
              <>
                <div className="flex gap-6 py-6" style={{ color: primary }}>
                  {[Heart, Mail, ShoppingBag].map((Icon, i) => (
                    <Icon size={48} key={i} strokeWidth={p.direction?.icons === "Bold" ? 3 : 1.5} />
                  ))}
                </div>
                {preference("icons", "Which style suits your brand?", ["Fine lines", "Bold"])}
              </>
            )}
            {page === 7 && (
              <>
                <div
                  className="grid gap-4 rounded-xl bg-white p-4"
                  style={{ gridTemplateColumns: p.direction?.layout === "Side by side" ? "1fr 1fr" : "1fr" }}
                >
                  <div className="h-32 overflow-hidden rounded-lg" style={{ background: primary }}>
                    {images[0] && <AssetImage project={p} file={images[0]} />}
                  </div>
                  <p className="self-center text-xl" style={style}>
                    {title}
                  </p>
                </div>
                {preference("layout", "How should your image and headline sit together?", [
                  "Stacked",
                  "Side by side",
                ])}
              </>
            )}
            {page === 8 && (
              <>
                <strong>{channel}</strong>
                {channel === "Social post" ? (
                  <div className="rr-intake !min-h-0">
                    <ProjectPoster p={p} />
                  </div>
                ) : (
                  <p>Subject · {subject}</p>
                )}
                <p className="whitespace-pre-line">
                  {channel === "Social post" ? caption : body.join("\n\n")}
                </p>
              </>
            )}
          </article>
        </div>
      </DialogContent>
    </Dialog>
  )
}
