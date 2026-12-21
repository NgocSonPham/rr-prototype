import type { AgentId } from "../lib/mock"

// Flat mascot art on a steel-blue disc, in the style of the crew chart.
const BG = "#4b7aa5"
const eye = (x: number, y: number, r = 3.2) => (
  <g>
    <circle cx={x} cy={y} r={r} fill="#fff" />
    <circle cx={x + 0.4} cy={y + 0.3} r={r * 0.55} fill="#1d2433" />
    <circle cx={x + 0.9} cy={y - 0.6} r={r * 0.18} fill="#fff" />
  </g>
)

const ART: Record<AgentId, React.ReactNode> = {
  chief: (
    <g>
      <path d="M22 50c0-9 6-15 14-15 6 0 10 4 10 9 0 6-6 9-13 9-5 0-8-1-11-3z" fill="#f4f6f8" />
      <path d="M30 40c4 0 8 2 10 6-5 1-9 0-12-3z" fill="#9fb8cf" />
      <path d="M36 36c-2-6-2-12 1-16" stroke="#f4f6f8" strokeWidth="5" strokeLinecap="round" fill="none" />
      <circle cx="39" cy="18" r="5.5" fill="#f4f6f8" />
      <path d="M44 17l9 2.5-9 1.5z" fill="#f2a33a" />
      <circle cx="40.5" cy="17" r="1.3" fill="#1d2433" />
      <path d="M31 53l-1 6M37 53l1 6" stroke="#f2a33a" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  ),
  ollie: (
    <g>
      <path d="M18 20l6 6M46 20l-6 6" stroke="#8d939c" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="32" cy="38" rx="15" ry="17" fill="#b7bcc4" />
      <ellipse cx="32" cy="44" rx="9" ry="10" fill="#e6e2d8" />
      <path d="M26 44h12M27 48h10" stroke="#c9c2b3" strokeWidth="1.2" />
      <circle cx="26" cy="31" r="6" fill="#fff" stroke="#3a3f4a" strokeWidth="1.6" />
      <circle cx="38" cy="31" r="6" fill="#fff" stroke="#3a3f4a" strokeWidth="1.6" />
      <path d="M32 31h0" stroke="#3a3f4a" strokeWidth="1.6" />
      <circle cx="26.5" cy="31.5" r="2.6" fill="#1d2433" />
      <circle cx="38.5" cy="31.5" r="2.6" fill="#1d2433" />
      <path d="M30 36l2 3 2-3z" fill="#f2a33a" />
      <path d="M27 55l-1 3M37 55l1 3" stroke="#f2a33a" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  ),
  inky: (
    <g>
      {[18, 25, 32, 39, 46].map((x, i) => (
        <path key={x} d={`M${x} 38c${i % 2 ? 3 : -3} 6 ${i % 2 ? -2 : 2} 10 ${i % 2 ? 2 : -2} 14`} stroke="#f4f1ec" strokeWidth="4.5" strokeLinecap="round" fill="none" />
      ))}
      <ellipse cx="32" cy="29" rx="13" ry="13" fill="#f4f1ec" />
      {eye(27, 29, 2.8)}
      {eye(37, 29, 2.8)}
      <path d="M29 35c2 1.5 4 1.5 6 0" stroke="#1d2433" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <rect x="44" y="40" width="11" height="8" rx="1.2" fill="#2c3a4f" />
      <rect x="45.5" y="41.5" width="8" height="5" fill="#7fd4cf" />
    </g>
  ),
  bea: (
    <g>
      <ellipse cx="19" cy="32" rx="9" ry="6" fill="#d7ecfb" opacity=".95" transform="rotate(-20 19 32)" />
      <ellipse cx="45" cy="32" rx="9" ry="6" fill="#d7ecfb" opacity=".95" transform="rotate(20 45 32)" />
      <ellipse cx="32" cy="40" rx="11" ry="14" fill="#f6c836" />
      <path d="M21.5 40h21M22.5 46h19M25 51.5h14" stroke="#2b2a2a" strokeWidth="3" />
      <circle cx="32" cy="24" r="9" fill="#f6c836" />
      {eye(28.5, 24, 2.4)}
      {eye(35.5, 24, 2.4)}
      <path d="M28 15l-2-5M36 15l2-5" stroke="#2b2a2a" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="26" cy="10" r="1.6" fill="#2b2a2a" />
      <circle cx="38" cy="10" r="1.6" fill="#2b2a2a" />
      <path d="M28 41l3 3 5-6" stroke="#3aa76d" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  ),
  zip: (
    <g>
      <path d="M30 34L8 24c6 10 14 14 22 14z" fill="#59b49a" />
      <path d="M34 34l22-10c-6 10-14 14-22 14z" fill="#59b49a" />
      <path d="M12 27l14 7M52 27l-14 7" stroke="#8fd4bf" strokeWidth="1" />
      <ellipse cx="32" cy="38" rx="8" ry="12" fill="#e9eef3" />
      <circle cx="32" cy="25" r="7.5" fill="#62b8a4" />
      {eye(29.5, 24.5, 2.2)}
      {eye(34.5, 24.5, 2.2)}
      <path d="M32 29l10 4" stroke="#2b2a2a" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M29 50l-2 5M35 50l2 5" stroke="#4b6c86" strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  coco: (
    <g>
      <path d="M30 14c-1-4 1-6 2-7 0 3 2 4 3 6 1-2 3-3 4-3-1 3-2 5-4 6z" fill="#f6c836" />
      <ellipse cx="32" cy="38" rx="13" ry="15" fill="#f4f6f8" />
      <ellipse cx="32" cy="27" rx="11" ry="10" fill="#f4f6f8" />
      <ellipse cx="25" cy="30" rx="3" ry="2.2" fill="#f7c6c6" />
      <ellipse cx="39" cy="30" rx="3" ry="2.2" fill="#f7c6c6" />
      {eye(27.5, 26, 2.6)}
      {eye(36.5, 26, 2.6)}
      <path d="M29 30c0 4 6 4 6 0z" fill="#3a3f4a" />
      <rect x="8" y="16" width="10" height="7" rx="2" fill="#fff" />
      <path d="M13 21.5c-2-1.6-3-2.5-1.6-3.4 .7-.4 1.3 0 1.6.5.3-.5.9-.9 1.6-.5 1.4.9.4 1.8-1.6 3.4z" fill="#e5484d" />
      <rect x="46" y="14" width="11" height="7" rx="2" fill="#fff" />
      <circle cx="49" cy="17.5" r=".9" fill="#5b6270" />
      <circle cx="51.5" cy="17.5" r=".9" fill="#5b6270" />
      <circle cx="54" cy="17.5" r=".9" fill="#5b6270" />
    </g>
  ),
  closer: (
    <g>
      <path d="M18 26l3-13 9 8zM46 26l-3-13-9 8z" fill="#e9a35a" />
      <ellipse cx="32" cy="36" rx="15" ry="14" fill="#f0b46e" />
      <path d="M26 24l1 4M32 22v5M38 24l-1 4" stroke="#c07a33" strokeWidth="1.6" strokeLinecap="round" />
      {eye(26.5, 34, 2.8)}
      {eye(37.5, 34, 2.8)}
      <path d="M30.5 40l1.5 1.8 1.5-1.8z" fill="#e5484d" />
      <path d="M32 42c-1 2-3 2-4 1M32 42c1 2 3 2 4 1" stroke="#3a3f4a" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M14 38l7 1M14 42l7-1M50 38l-7 1M50 42l-7-1" stroke="#fff" strokeWidth="1" strokeLinecap="round" />
      <rect x="40" y="46" width="14" height="9" rx="3" fill="#fff" />
      <path d="M44 55l-1 3 4-3z" fill="#fff" />
      <circle cx="44" cy="50.5" r="1" fill="#5b6270" /><circle cx="47" cy="50.5" r="1" fill="#5b6270" /><circle cx="50" cy="50.5" r="1" fill="#5b6270" />
    </g>
  ),
  scout: (
    <g>
      <path d="M17 14l6 14 6-6zM47 14l-6 14-6-6z" fill="#e8733a" />
      <path d="M19.5 18l3.5 8 3-3zM44.5 18l-3.5 8-3-3z" fill="#2b2a2a" opacity=".35" />
      <path d="M16 30c0-7 7-11 16-11s16 4 16 11c0 9-8 16-16 18-8-2-16-9-16-18z" fill="#e8733a" />
      <path d="M18 33c4 0 9 4 14 13-6-1-13-6-14-13zM46 33c-4 0-9 4-14 13 6-1 13-6 14-13z" fill="#fbf4ea" />
      {eye(26, 31, 2.5)}
      {eye(38, 31, 2.5)}
      <ellipse cx="32" cy="40" rx="2.4" ry="1.8" fill="#2b2a2a" />
      <circle cx="44" cy="44" r="6" fill="#cfe6f7" fillOpacity=".55" stroke="#2c3a4f" strokeWidth="2" />
      <path d="M48 48l5 5" stroke="#2c3a4f" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10 50v-4M13 50v-7M16 50v-5" stroke="#fff" strokeWidth="2" />
    </g>
  ),
}

export function AgentArt({ id, size }: { id: AgentId; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ display: "block" }}>
      <circle cx="32" cy="32" r="32" fill={BG} />
      <g clipPath={undefined}>{ART[id]}</g>
    </svg>
  )
}
