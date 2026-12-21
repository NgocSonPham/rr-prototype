import { useState } from "react"
import { HexColorPicker } from "react-colorful"
import { Check, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
import { palette } from "./adapter"
import type { PanelProps } from "./adapter"

export function Palette({ p, update }: PanelProps) {
  const colors = palette(p.profile)
  const [index, setIndex] = useState<number | null>(null)
  const [raw, setRaw] = useState("")
  const hex = "#" + raw.trim().replace(/^#/, "").toLowerCase()
  const valid = /^#[0-9a-f]{6}$/.test(hex)
  const duplicate = colors.some((v, i) => i !== index && v === hex)
  const setColors = (values: string[]) => {
    if (!values.length || values.length > 5 || new Set(values).size !== values.length) return
    const [value, ...accents] = values
    update({
      profile: {
        ...p.profile,
        color: { value, accents, source: "Edited by you", edited: true, version: p.version },
      },
    })
    setIndex(null)
  }
  const spare = ["#426bbc", "#e1b64c", "#28745c", "#e28a72", "#181619"].find((c) => !colors.includes(c))
  return (
    <fieldset className="brand-colors">
      <legend>
        Brand palette{" "}
        <small>
          {p.profile.color?.source?.replace(/^https?:\/\/([^/]+).*$/, "$1") || "Suggested"} · {colors.length}/5
        </small>
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        {[...colors, ...(colors.length < 5 ? [""] : [])].map((color, i) => {
          const title = color
            ? (i === 0 ? "Primary" : "Accent " + i) + " " + color.toUpperCase()
            : "Add color"
          const apply = (primary: boolean) => {
            if (!valid || duplicate) return
            const next = [...colors]
            next[i] = hex
            setColors(primary ? [hex, ...next.filter((x) => x !== hex)] : next)
          }
          return (
            <Popover
              key={i}
              open={index === i}
              onOpenChange={(open) => {
                setRaw(color || spare || "")
                setIndex(open ? i : null)
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={title}
                  title={title}
                  className={"color-dot" + (i === 0 ? " primary-dot" : "")}
                  style={{ backgroundColor: color || "white" }}
                >
                  {color ? i === 0 ? <Check size={15} /> : null : <Plus size={17} />}
                </button>
              </PopoverTrigger>
              <PopoverContent
                aria-label={title}
                collisionPadding={14}
                className="rr-color-picker w-[min(288px,90vw)] rounded-2xl bg-white text-stone-950 shadow-xl"
              >
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    apply(false)
                  }}
                >
                  <strong>{color ? (i === 0 ? "Primary color" : "Accent color") : "New color"}</strong>
                  <HexColorPicker color={valid ? hex : color || spare} onChange={setRaw} />
                  <label className="flex items-center gap-3">
                    Hex
                    <Input
                      className="font-mono"
                      value={raw}
                      maxLength={7}
                      aria-invalid={!valid || duplicate}
                      onChange={(e) => setRaw(e.target.value)}
                    />
                  </label>
                  {(!valid || duplicate) && (
                    <small role="alert" className="text-red-700">
                      {duplicate ? "Already in this palette." : "Enter six hex digits."}
                    </small>
                  )}
                  <div className="flex items-center gap-2">
                    {color && colors.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="Remove color"
                        onClick={() => setColors(colors.filter((_, j) => j !== i))}
                      >
                        <Trash2 />
                      </Button>
                    )}
                    {i > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        className="px-2"
                        disabled={!valid || duplicate}
                        onClick={() => apply(true)}
                      >
                        Make primary
                      </Button>
                    )}
                    <Button
                      type="submit"
                      disabled={!valid || duplicate}
                      className="ml-auto bg-red-700 text-white hover:bg-red-800"
                    >
                      {color ? "Apply" : "Add"}
                    </Button>
                  </div>
                </form>
              </PopoverContent>
            </Popover>
          )
        })}
        <span className="ml-1 text-xs text-stone-600">Primary · {colors[0]?.toUpperCase()}</span>
      </div>
    </fieldset>
  )
}
