"use client"

import { Check } from "lucide-react"
import { HexColorPicker } from "react-colorful"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import styles from "./look-color.module.css"

const BRAND = ["#0F3D3E", "#2563EB", "#14171F", "#C2410C", "#7C3AED"]
const PAPER = ["#FFFFFF", "#F9F8F5", "#F1F5F9", "#EFF6FF", "#F0FDF4"]
const LINES = ["#D9D4C7", "#CBD5E1", "#94A3B8", "#475569", "#1B2A4A"]

type ColorProps = {
  label: "Color" | "Background" | "Border" | "Stroke color"
  value: string
  onChange: (color: string) => void
}

function Palette({ label, value, onChange }: ColorProps) {
  const options = label === "Color" ? BRAND : label === "Background" || label === "Stroke color" ? PAPER : LINES
  return (
    <ToggleGroup type="single" aria-label={`${label} presets`} value={value.toUpperCase()}
      onValueChange={(color) => { if (color) onChange(color) }} className="w-full justify-between">
      {options.map((color) => (
        <ToggleGroupItem key={color} value={color} aria-label={`Use color ${color}`} className="size-11 p-0">
          <span className={cn("grid size-7 place-items-center rounded-full border border-black/10",
            value.toUpperCase() === color && "ring-2 ring-primary ring-offset-2 ring-offset-card")}
            style={{ backgroundColor: color }}>
            {value.toUpperCase() === color && <Check aria-hidden className={label === "Color" || LINES.slice(3).includes(color) ? "text-white" : "text-black"} />}
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function LookColor({ label, value, onChange }: ColorProps) {
  const brand = label === "Color"
  const background = label === "Background"
  const valid = /^#[a-f\d]{6}$/i.test(value)
  const color = valid ? value : background ? "#FFFFFF" : "#1B2A4A"
  const title = brand ? "Brand color" : label
  const placeholder = brand ? "#0F3D3E" : background ? "Default" : "None"
  const input = {
    value, placeholder, maxLength: 7, spellCheck: false, autoComplete: "off",
    "aria-invalid": !valid && (brand || !!value),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value
      onChange(/^[a-f\d]{6}$/i.test(next) ? "#" + next : next)
    },
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="font-medium">{title}</span>
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", brand && "@min-[370px]:flex-nowrap")}>
        <div className={cn("flex min-w-0 flex-1 items-center rounded-[10px] border border-border-strong bg-card focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20",
          brand && "basis-full @min-[370px]:basis-0")}>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Choose ${title.toLowerCase()}`}>
                <span aria-hidden className="size-6 rounded-md border border-black/15" style={{
                  background: !value && label === "Border" ? "linear-gradient(135deg, transparent 46%, var(--faint) 48% 52%, transparent 54%)" : color,
                }} />
              </Button>
            </PopoverTrigger>
            <PopoverContent aria-label={title} align="start" collisionPadding={12} sideOffset={6}
              className="flex max-h-[var(--radix-popover-content-available-height)] w-[280px] max-w-[calc(100vw-24px)] flex-col gap-2 overflow-y-auto rounded-xl p-3">
              <div className="flex items-center justify-between">
                <PopoverTitle>{title}</PopoverTitle>
                {!brand && <Button type="button" variant="link" className="h-11 px-1" onClick={() => onChange("")}>
                  {background ? "Use default" : "No border"}
                </Button>}
              </div>
              <HexColorPicker className={styles.picker} color={color} onChange={(next) => onChange(next.toUpperCase())} />
              <Palette label={label} value={value} onChange={onChange} />
              <label className="flex items-center gap-3 text-sm">
                Hex
                <Input {...input} aria-label={`${title} hex`} className="h-11 font-mono" />
              </label>
            </PopoverContent>
          </Popover>
          <Input {...input} aria-label={brand ? "Color code" : label} className="h-11 border-0 px-0 pr-1 font-mono shadow-none focus-visible:ring-0" />
        </div>
        {brand && <div className="w-full @min-[370px]:w-[220px] @min-[510px]:w-[calc(50%-6px)]"><Palette label={label} value={value} onChange={onChange} /></div>}
      </div>
    </div>
  )
}
