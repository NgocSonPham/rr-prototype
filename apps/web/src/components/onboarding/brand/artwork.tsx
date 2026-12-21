import Image from "next/image"
import { useId } from "react"

export function Agent({ name, size = 34 }: { name: string; size?: number }) {
  return (
    <Image
      src={"/onboarding/" + name + ".png"}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full ring-2 ring-white"
    />
  )
}

export function Botanical({ abstract = false }: { abstract?: boolean }) {
  const id = useId()
  return (
    <svg
      className="block size-full"
      viewBox="0 0 420 270"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={abstract ? "Abstract brand illustration" : "Illustrated poppies and foliage"}
    >
      <defs>
        <linearGradient id={id} x2="0.7" y2="1">
          <stop stopColor="#ffe9cf" />
          <stop offset="1" stopColor="#f4b494" />
        </linearGradient>
        <linearGradient id={id + "p"} x2="0.2" y2="1">
          <stop stopColor="#ff5942" />
          <stop offset=".54" stopColor="#ee2525" />
          <stop offset="1" stopColor="#920933" />
        </linearGradient>
      </defs>
      <rect width="420" height="270" fill={"url(#" + id + ")"} />
      {abstract ? (
        Array.from({ length: 14 }, (_, i) => (
          <ellipse
            key={i}
            transform={"rotate(-32 200 135)"}
            cx={i * 32 - 20}
            cy="135"
            rx="62"
            ry="175"
            fill={i % 2 ? "#c41436" : "#fa6342"}
            stroke="#ffd4b4"
            strokeWidth="2"
          />
        ))
      ) : (
        <>
          {[
            [75, 104, -12],
            [221, 72, 12],
            [362, 134, 15],
            [186, 220, 8],
            [284, 190, -20],
          ].map(([x, y, r]) => (
            <g key={x} transform={"translate(" + x + " " + y + ") rotate(" + r + ")"}>
              <path d="M0 0Q25 90 10 290" fill="none" stroke="#29402b" strokeWidth="4" />
              <path
                d="M15 150Q-57 124 -73 42Q-13 54 15 150M12 189Q16 93 87 59Q75 141 12 189"
                fill="#344c32"
              />
            </g>
          ))}
          {[
            [58, 94, 86, 14],
            [352, 110, 87, 80],
            [213, 66, 102, 10],
            [114, 256, 70, 6],
            [266, 204, 100, 40],
          ].map(([x, y, r, angle], j) => (
            <g
              key={x}
              transform={"translate(" + x + " " + y + ") rotate(" + angle + ") scale(" + r / 100 + ")"}
            >
              {Array.from({ length: 7 }, (_, i) => (
                <g key={i} transform={"rotate(" + i * 51.43 + ")"}>
                  <path
                    d="M0 9C-62 -40 -59 -90 -19 -93Q-6 -102 14 -94C61 -101 56 -31 0 9"
                    fill={j === 1 || j === 3 ? "#fff2d8" : "url(#" + id + "p)"}
                    stroke="#ffaf8a"
                    strokeOpacity=".35"
                  />
                  {[0, 1, 2, 3].map((k) => (
                    <path
                      key={k}
                      d={"M0 -10 Q" + (k * 11 - 25) + " -40 " + (k * 17 - 29) + " -82"}
                      stroke="#7e2733"
                      fill="none"
                      opacity=".16"
                    />
                  ))}
                </g>
              ))}
              <circle r="21" fill="#341525" />
              {Array.from({ length: 23 }, (_, i) => (
                <circle
                  key={i}
                  transform={"rotate(" + i * 15.65 + ")"}
                  cy={i % 2 ? 22 : 26}
                  r="2.4"
                  fill="#46162a"
                />
              ))}
              <circle r="11" fill="#e7b45e" />
            </g>
          ))}
        </>
      )}
    </svg>
  )
}

// Static Poppy & Pine sample only. Never render real project data with this.
export function Poster() {
  return (
    <div className="poster" style={{ backgroundColor: "#8c273c" }}>
      <div className="aspect-[1.76] w-full overflow-hidden">
        <Botanical />
      </div>
      <div className="flex items-center gap-3 p-5" style={{ color: "#fff" }}>
        <span className="font-serif text-5xl leading-none">✿</span>
        <div className="min-w-0">
          <div className="break-words font-serif text-3xl leading-tight tracking-tight">
            Poppy &amp; Pine
          </div>
          <p className="mt-1 text-xs opacity-90">Seasonal bouquets, hand-tied in Portland.</p>
        </div>
      </div>
    </div>
  )
}

export function Showcase() {
  return (
    <aside className="showcase">
      <div className="orbit" />
      <div className="stack">
        <div className="tilt">
          <Poster />
        </div>
        <div className="swatches">
          <span>Brand palette</span>
          <div className="mt-2 flex overflow-hidden rounded-lg">
            {["#8c273c", "#ec392f", "#ffb696", "#ffebce", "#324b33"].map((c) => (
              <i className="h-9 w-9" key={c} style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="note">
          <Agent name="inky" />
          <div>
            <b>Inky</b> · Brand voice<div className="text-sm text-zinc-900">Warm and personal</div>
          </div>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-6 text-center text-xs text-white/90">
        Sample Brand Kit · Poppy &amp; Pine
      </div>
    </aside>
  )
}
