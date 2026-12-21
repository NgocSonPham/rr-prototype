"use client"

import * as React from "react"
import { CheckIcon, ChevronDownIcon, PlusIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "./command"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

export type SelectMenuOption = { value: string; label: string }

/**
 * A compact select in the app's own style (not the browser's list): a 32 px
 * button that opens a searchable list with a check on the chosen row. With
 * `onCreate`, the list ends with "+ New …": typing a name that is not in the
 * list offers to add it, and the new value is chosen at once.
 */
export function SelectMenu({
  value, options, onChange, label, disabled, className, search, onCreate, createNoun = "item", createProblem,
}: {
  value: string
  options: SelectMenuOption[]
  onChange: (value: string) => void
  /** The field's accessible name, e.g. "Category". */
  label: string
  disabled?: boolean
  className?: string
  /** Show the search field. On by default for long lists and whenever adding is allowed. */
  search?: boolean
  /** Adds an option from the typed name and returns its value (or throws a message to show). */
  onCreate?: (name: string) => Promise<string>
  /** "category" in "+ New category" and "Add category “Books”". */
  createNoun?: string
  /** A reason the typed name cannot be added (too long, taken), or "". */
  createProblem?: (name: string) => string | null
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const input = React.useRef<HTMLInputElement>(null)
  const chosen = options.find((option) => option.value === value)
  const searchable = search ?? (!!onCreate || options.length > 7)
  const typed = query.trim()
  const exists = options.some((option) => option.label.toLocaleLowerCase() === typed.toLocaleLowerCase())

  const close = (next: boolean) => {
    setOpen(next)
    if (!next) { setQuery(""); setError("") }
  }

  const create = async () => {
    if (!onCreate || !typed || busy) return
    const problem = createProblem?.(typed) ?? null
    if (problem) { setError(problem); return }
    setBusy(true)
    try {
      onChange(await onCreate(typed))
      close(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : `The ${createNoun} could not be added.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={close}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={`${label}: ${chosen?.label ?? "none"}`}
          className={cn(
            "inline-flex h-8 min-w-0 items-center gap-1.5 rounded-lg border bg-card pr-1.5 pl-2.5 text-[13px] font-medium text-foreground hover:border-border-strong focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-70 disabled:hover:border-border",
            open && "border-primary",
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left">{chosen?.label ?? "Choose…"}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[240px] rounded-xl p-0" onOpenAutoFocus={(event) => { if (!searchable) return; event.preventDefault(); input.current?.focus() }}>
        <Command loop>
          {searchable && (
            <CommandInput
              ref={input}
              value={query}
              onValueChange={(next) => { setQuery(next); setError("") }}
              placeholder={onCreate ? `Find or add a ${createNoun}` : "Search"}
              aria-label={onCreate ? `Find or add a ${createNoun}` : `Search ${label.toLowerCase()}`}
              maxLength={120}
            />
          )}
          <CommandList className="p-1">
            {!onCreate && <CommandEmpty className="py-4 text-center text-[13px] text-muted-foreground">No match</CommandEmpty>}
            <CommandGroup className="p-0">
              {options.map((option) => (
                <CommandItem
                  key={option.value || "__none__"}
                  value={`${option.label} ${option.value}`}
                  onSelect={() => { onChange(option.value); close(false) }}
                  className="min-h-9 rounded-lg px-2.5 text-[13px]"
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <CheckIcon className={cn("size-4 text-primary!", option.value === value ? "opacity-100" : "opacity-0")} aria-hidden />
                </CommandItem>
              ))}
            </CommandGroup>
            {onCreate && (
              <>
                <CommandSeparator className="mx-0 my-1" />
                <CommandGroup forceMount className="p-0">
                  {typed && !exists ? (
                    <CommandItem forceMount value={`__create__ ${typed}`} disabled={busy} onSelect={() => void create()} className="min-h-9 rounded-lg px-2.5 text-[13px] font-medium text-primary">
                      <PlusIcon className="size-4 text-primary!" aria-hidden />
                      <span className="min-w-0 truncate">Add {createNoun} “{typed}”</span>
                    </CommandItem>
                  ) : (
                    <CommandItem forceMount value="__new__" onSelect={() => input.current?.focus()} className="min-h-9 rounded-lg px-2.5 text-[13px] text-muted-foreground">
                      <PlusIcon className="size-4" aria-hidden />
                      <span>New {createNoun}</span>
                    </CommandItem>
                  )}
                </CommandGroup>
              </>
            )}
          </CommandList>
          {error && <p role="alert" className="m-0 border-t px-3 py-2 text-[12px] text-destructive">{error}</p>}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
