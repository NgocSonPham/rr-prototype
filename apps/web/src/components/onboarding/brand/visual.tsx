import Image from "next/image"
import { useEffect, useState } from "react"
import { readImage, gallery, type BrandImage } from "./media"
import { palette, type Profile, type Project } from "./adapter"
import { posterFont } from "./poster-font"

export function AssetImage({
  project,
  file,
  contain = false,
  fallback,
}: {
  project: Pick<Project, "organizationId" | "id">
  file: BrandImage
  contain?: boolean
  fallback?: React.ReactNode
}) {
  const [src, setSrc] = useState<string | null>(null)
  const { organizationId, id } = project
  useEffect(() => {
    if (file.id.startsWith("/demo/workoptional/")) return
    let current = true,
      url = ""
    readImage({ organizationId, id }, file)
      .then((blob) => {
        if (!current) return
        if (blob) url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => {
        if (current) setSrc("")
      })
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, organizationId, id])
  const url = file.id.startsWith("/demo/workoptional/") ? file.id : src
  if (!url) return fallback ?? <small>{src === null ? "…" : "Missing"}</small>
  return (
    <Image
      src={url}
      alt={file.name}
      width={440}
      height={240}
      unoptimized
      className={"size-full " + (contain ? "object-contain" : "object-cover")}
    />
  )
}

function luminanceOf(color: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const value = parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return sum + weight * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  }, 0)
}

export function ProjectPoster({ p, profile = p.profile }: { p: Project; profile?: Profile }) {
  const { logos, images } = gallery(p)
  const name = profile.title?.value?.trim() || profile.name?.value?.trim() || "Your brand"
  const description = profile.subtitle?.value?.trim() || profile.description?.value?.trim()
  const colors = palette(profile)
  const color = colors[0] || "#8c273c"
  const swatches = colors.length ? colors : [color]
  const light = luminanceOf(color) > 0.179
  const initial = name.charAt(0).toUpperCase()
  const fontFamily = posterFont((p as Project & { font?: string }).font)
  return (
    <div className="poster" style={{ backgroundColor: color }}>
      <div className="aspect-[1.76] w-full overflow-hidden">
        {images[0] ? (
          <AssetImage key={images[0].id} project={p} file={images[0]} />
        ) : (
          <div
            className="size-full relative overflow-hidden"
            aria-hidden="true"
            style={{
              background:
                "linear-gradient(135deg, " + color + ", " + (swatches[1] || color) + ")",
            }}
          >
            <div className="absolute -top-1/3 left-[10%] aspect-square w-[70%] rounded-full border-[2.8rem] border-white/20" />
            <div className="absolute top-1/4 left-1/2 aspect-square w-[64%] rounded-full bg-black/10" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 p-5" style={{ color: light ? "#000" : "#fff" }}>
        {logos[0] ? (
          <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1">
            <AssetImage key={logos[0].id} project={p} file={logos[0]} contain />
          </span>
        ) : (
          <span
            className="poster-display grid size-14 shrink-0 place-items-center rounded-xl bg-white text-3xl leading-none"
            style={{ color, fontFamily }}
            aria-hidden="true"
          >
            {initial}
          </span>
        )}
        <div className="min-w-0">
          <div
            className="poster-display break-words text-3xl leading-tight tracking-tight min-[751px]:max-lg:text-2xl"
            style={{ fontFamily }}
          >
            {name}
          </div>
          {description && (
            <p className="mt-1 text-xs opacity-90" style={{ fontFamily }}>
              {description}
            </p>
          )}
        </div>
      </div>
      <div className="flex h-2.5" aria-label="Preview colors">
        {swatches.map((c) => (
          <span key={c} title={c} className="flex-1" style={{ background: c }} />
        ))}
      </div>
    </div>
  )
}
