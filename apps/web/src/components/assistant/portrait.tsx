import { useId } from "react"
export const colors = [
  ["Coral", "#ff725e", "#c6183b", "#751735"],
  ["Ocean", "#67cce9", "#3074c5", "#193471"],
  ["Mint", "#7bdab7", "#159880", "#155350"],
  ["Lilac", "#c4a8ff", "#8157d9", "#453376"],
  ["Amber", "#ffc858", "#ec792c", "#8c361a"],
]

export function Portrait({ index = 0 }: { index?: number }) {
  const [, hi, mid, lo] = colors[index]
  const id = useId()
  const ears = [
    <>
      <path d="M60 33V17" stroke={lo} strokeWidth="4" />
      <circle cx="60" cy="13" r="8" fill={mid} />
      <circle cx="58" cy="11" r="3" fill={hi} />
    </>,
    <>
      <path d="M32 39Q10 1 23 8L56 29M88 39Q110 1 97 8L64 29" fill={mid} />
    </>,
    <>
      <path d="M60 37Q23 12 35 6Q59 4 60 27Q63 1 90 8Q88 31 60 37" fill={mid} />
    </>,
    <>
      <path d="M50 28L60 6L70 28M24 38L25 12L46 30M96 38L95 12L74 30" fill={mid} />
    </>,
    <>
      <circle cx="28" cy="32" r="16" fill={mid} />
      <circle cx="92" cy="32" r="16" fill={mid} />
    </>,
  ]
  return (
    <svg className="bot" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".45" y2="1">
          <stop stopColor={hi} />
          <stop offset=".72" stopColor={mid} />
          <stop offset="1" stopColor={lo} />
        </linearGradient>
      </defs>
      {ears[index]}
      <g fill={`url(#${id})`}>
        <rect x="3" y="51" width="114" height="33" rx="15" />
        <rect x="11" y="25" width="98" height="81" rx="38" />
      </g>
      <path
        d="M24 48Q34 27 70 30"
        fill="none"
        stroke="white"
        strokeOpacity=".42"
        strokeLinecap="round"
        strokeWidth="3"
      />
      <rect x="20" y="41" width="80" height="55" rx="26" fill="#fffaf5" />
      <g className="eyes" fill="#252437">
        <rect x="38" y="55" width="9" height="17" rx="5" />
        <rect x="73" y="55" width="9" height="17" rx="5" />
      </g>
      <path d="M54 74Q60 81 66 74" stroke="#252437" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <g fill={hi} opacity=".65">
        <ellipse cx="35" cy="76" rx="6" ry="3" />
        <ellipse cx="85" cy="76" rx="6" ry="3" />
      </g>
    </svg>
  )
}
