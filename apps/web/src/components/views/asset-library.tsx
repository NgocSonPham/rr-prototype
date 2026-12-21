"use client"

import { AssetBrowser, type FileAction, type FolderPage } from "./asset-browser"
import { LoadingState } from "../ui/loading-state"
import { useEffect, useState } from "react"
import {
  ArrowDownToLine,
  Check,
  Copy,
  FileText,
  Film,
  Images,
  LayoutGrid,
  Link2,
  List,
  Search,
  Trash2,
  Building2,
  ChevronDown,
  Rocket,
  X,
} from "lucide-react"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "../ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { SelectMenu } from "../ui/select-menu"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { categories, classify, sizeLabel, type Asset, type Access, type Scope } from "@/lib/assets"
import { assetRequest } from "@/lib/data/assets"
import { cn } from "@/lib/utils"

type Page = FolderPage & { urls?: Record<string,string>; items: Asset[]; more: boolean; access: Access }
type Props = {
  scope: Scope
  companyName: string
  projectName?: string
  directory?: { id: string; name: string }[]
  onSelectProject?: (id: string) => void
  attached?: boolean
  onLibrary?: (next: Scope["library"] | "attached") => void
}
const field = "min-w-0 h-9 rounded-lg border bg-white px-3 text-sm focus-visible:outline-primary"
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.")

const categoryOptions = categories.map(value => ({ value, label: value }))

function LibraryPicker({ projects, project, choose }: {
  projects: NonNullable<Props["directory"]>
  project: string | null
  choose: Props["onSelectProject"]
}) {
  const [open, setOpen] = useState(false)
  const selected = projects.find(row => row.id === project)
  const shared = "Shared company files"
  const Icon = selected ? Rocket : Building2
  function pick(id: string) {
    setOpen(false)
    if (id !== (project ?? "")) choose?.(id)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={"Show files from: " + (selected?.name ?? shared)}
          className="w-full min-w-0 justify-start rounded-lg sm:w-72 sm:shrink">
          <Icon className="text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-left">{selected?.name ?? shared}</span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-[min(24rem,calc(100vw-2rem))] rounded-xl p-0">
        <Command label="Find a project" loop>
          <CommandInput placeholder="Find a project" aria-label="Find a project" />
          <CommandList className="p-1">
            <CommandEmpty>No matching projects</CommandEmpty>
            <CommandItem value={shared} onSelect={() => pick("")} className="min-h-10 gap-3 rounded-lg px-3">
              <Building2 />{shared}{!selected && <Check className="ml-auto text-primary!" />}
            </CommandItem>
            <CommandGroup heading="My projects" className="mt-1 border-t px-0">
              {projects.map(row => (
                <CommandItem key={row.id} value={row.name + " " + row.id} onSelect={() => pick(row.id)}
                  className={cn("min-h-10 gap-3 rounded-lg px-3", row.id === project && "bg-primary/5")}>
                  <Rocket />
                  <span className="min-w-0 flex-1 wrap-anywhere">{row.name}</span>
                  {row.id === project && <Check className="text-primary!" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function Preview({ item, url, detail }: { item: Asset; url?: string; detail?: boolean }) {
  const [failed, setFailed] = useState<string>()
  const video = item.mime.startsWith("video/")
  if (url && failed === url) return <span className="text-xs text-muted-foreground">Preview unavailable</span>
  if (url && video && detail)
    return <video className="h-full w-full" controls src={url} onError={() => setFailed(url)} />
  // Short-lived, authenticated Storage URLs should not go through the Next image proxy.
  if (url && item.mime.startsWith("image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        loading="lazy"
        src={url}
        onError={() => setFailed(url)}
        alt=""
        className="h-full w-full object-contain p-2"
      />
    )
  }
  if (detail && !url && (video || item.mime.startsWith("image/")))
    return <span className="text-sm text-muted-foreground">Preview unavailable</span>
  const Icon = video ? Film : item.mime.startsWith("image/") ? Images : FileText
  return <Icon className="size-7 text-muted-foreground" />
}

export default function AssetLibrary({
  scope,
  companyName,
  projectName,
  onLibrary,
  directory,
  onSelectProject,
  attached = false,
}: Props) {
  const shared = scope.library === "company" || attached
  const library = shared ? "company" : "project"
  const { company, project, user } = scope
  const [folder,setFolder] = useState<string|null>(null)
  const [page, setPage] = useState(0)
  const [dark, setDark] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState("recent")
  const [grid, setGrid] = useState(true)
  const [revision, refresh] = useState(0)
  const [result, setResult] = useState<Page>()
  const [error, setError] = useState("")
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [toast, setToast] = useState<{ text: string }>()
  const [item, select] = useState<Asset>()
  const [actions, setActions] = useState<HTMLDivElement | null>(null)
  const [upload, setUpload] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState("")
  const [issue, setIssue] = useState("")
  const [progress, setProgress] = useState(0)
  const [files, setFiles] = useState<File[]>([])
  const [name, setName] = useState("")
  const [category, setCategory] = useState("")
  const [tags, setTags] = useState("")
  const access = result?.access
  const edit = shared ? access?.edit_company : access?.edit_project
  const manage = shared ? access?.manage_company : access?.manage_project
  const owner = shared ? companyName : projectName

  useEffect(() => {
    let current = true
    const timer = setTimeout(
      async () => {
        try {
          const data = await assetRequest<Page>({ company, project, user, library }, "list", {
            page,
            query,
            filter,
            sort,
            linkedOnly: attached,
            folder,
          })
          if (current) {
            setResult(data)
            setUrls(data.urls ?? {})
          }
        } catch (e) {
          if (current) setError(message(e))
        }
      },
      query ? 250 : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [company, project, user, library, page, query, filter, sort, attached, revision, folder])

  useEffect(() => {
    const ids = result?.items.filter((i) => /^(image|video)\//.test(i.mime)).map((i) => i.id)
    if (!ids?.length) return
    let current = true
    async function sign() {
      try {
        const data = await assetRequest<{ urls: Record<string, string> }>(
          { company, project, user, library },
          "sign",
          { ids },
        )
        if (current) setUrls(data.urls)
      } catch {
        if (current) {
          setUrls({})
          setIssue("Previews unavailable. Check storage or refresh the page.")
        }
      }
    }
    if (!result?.urls) void sign()
    const timer = setInterval(sign, 240000)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [result, company, project, user, library])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  function reset(next = 0) {
    setResult(undefined)
    setUrls({})
    setPage(next)
    setError("")
    setIssue("")
    setToast(undefined)
    refresh((n) => n + 1)
  }
  function tab(next: "company" | "project" | "attached") {
    if (next === (attached ? "attached" : library)) return
    setQuery("")
    setFilter("")
    reset()
    onLibrary?.(next)
  }
  function close() {
    select(undefined)
    setConfirm(false)
    setUpload(false)
    setIssue("")
    setFiles([])
    setTags("")
    setCategory("")
    setProgress(0)
  }
  function fileAction(file: Asset, command: FileAction) {
    if (command === "download") return void act("download", file)
    select(file)
    setName(file.name)
    setIssue("")
    setConfirm(command === "remove")
    setRenaming(command === "rename")
  }
  async function act(action: string, targetFile = item) {
    setBusy(action)
    setIssue("")
    try {
      const target: Scope = { company, project, user, library }
      if (action === "download") {
        const { url } = await assetRequest<{ url: string }>(target, action, { id: targetFile?.id })
        window.location.assign(url)
        return
      }
      let success = ""
      if (action === "upload") {
        for (const file of files) {
          setBusy("Uploading " + file.name)
          setProgress(0)
          if (!classify(file.name, file.type) || file.size > 40 * 1024 * 1024 || !file.size)
            throw Error(file.name + " must be a supported image, video or document up to 40 MB.")
          await assetRequest(target, action, { file, tags, category, folder }, setProgress)
          setFiles((list) => list.slice(1))
        }
        success = files.length === 1 ? "File uploaded." : files.length + " files uploaded."
        setFilter("")
        setQuery("")
        setSort("recent")
      } else {
        const response = await assetRequest<{ message: string }>(target, action, { id: item?.id, name })
        success = response.message
      }
      close()
      reset()
      setToast({ text: success })
    } catch (e) {
      setIssue(message(e))
    } finally {
      setBusy("")
    }
  }
  if (!result && !error && !revision) return <LoadingState label="Loading assets" size="page" />
  return (
    <section className="h-full overflow-y-auto bg-white">
      <div className="mx-auto max-w-[1320px] px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="shrink-0 text-lg font-semibold tracking-tight text-foreground">Media Assets</h1>
          {!!directory?.length && <LibraryPicker projects={directory} project={project} choose={onSelectProject} />}
          <div className="ml-auto flex max-w-full" ref={setActions} />
        </div>
        {project && (
          <div className="mt-4 flex flex-wrap gap-x-4 border-b sm:gap-x-6">
            {(["project", "attached", "company"] as const).map((t) => {
              const active = t === (attached ? "attached" : library)
              return (
                <button
                  key={t}
                  aria-pressed={active}
                  onClick={() => tab(t)}
                  className={cn(
                    "shrink-0 border-b-2 py-3 text-[13px] font-medium",
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t === "project" ? "Project files" : t === "attached" ? "Attached" : directory ? "Shared company files" : "Company Assets"}
                </button>
              )
            })}
          </div>
        )}
        <div className="mt-5 mb-2 flex flex-wrap items-center gap-2">
          <label className="relative min-w-36 flex-1 basis-full sm:basis-36">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search assets"
              placeholder={folder ? "Search this folder" : "Search names or tags"}
              className={cn(field, "w-full pl-9")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                reset()
              }}
            />
          </label>
          <SelectMenu
            className="h-9 flex-1 sm:w-44 sm:flex-none"
            label="Category"
            value={filter}
            search={false}
            options={[
              { value: "", label: "All categories" },
              ...(shared ? [{ value: "brand", label: "Used in Brand Kit" }] : []),
              ...categoryOptions,
            ]}
            onChange={value => { if (value !== filter) { setFilter(value); reset() } }}
          />
          <SelectMenu
            className="h-9 w-24"
            label="Sort"
            value={sort}
            options={[
              { value: "recent", label: "Newest" },
              { value: "name", label: "Name" },
              { value: "size", label: "Largest" },
            ]}
            onChange={value => { if (value !== sort) { setSort(value); reset() } }}
          />
          <div className="flex rounded-lg border p-0.5">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                key={i}
                aria-label={i ? "List" : "Grid"}
                aria-pressed={grid === !i}
                onClick={() => setGrid(!i)}
                className={cn(
                  "grid size-8 place-items-center rounded-md",
                  grid === !i ? "bg-muted" : "text-muted-foreground",
                )}
              >
                <Icon size={16} />
              </button>
            ))}
          </div>
        </div>
        {toast && (
          <div className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-foreground py-1.5 pr-1.5 pl-4 text-sm text-background shadow-lg">
            <Check className="size-4 shrink-0 text-emerald-400" aria-hidden />
            <span role="status" className="min-w-0">{toast.text}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(undefined)}
              className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-white/10"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
        {issue && !item && !upload && <p role="alert">{issue}</p>}
        {error ? (
          <div role="alert" className="space-y-3 py-12 text-center text-sm">
            <p>{error}</p>
            <Button variant="outline" onClick={() => reset()}>
              Try again
            </Button>
            {folder && <Button variant="ghost" onClick={()=>{setFolder(null);reset()}}>Return to library</Button>}
          </div>
        ) : !result ? (
          <LoadingState label="Loading assets" />
        ) : (
          <AssetBrowser actions={actions} scope={{company,project,user,library}} data={{...result,folders:result.folders??[],trail:result.trail??[]}}
            edit={!!edit && !attached} manage={!!manage && !attached} grid={grid}
            open={id=>{setFolder(id);setFilter("");setQuery("");reset()}}
            refresh={text => { reset(); setToast({ text }) }}
            fileAction={fileAction}
            upload={dropped=>{setFiles(dropped);setUpload(true)}}
            empty={
          <div className="rounded-xl border border-dashed px-5 py-16 text-center">
            <Images className="mx-auto mb-4 size-9 text-muted-foreground" />
            <h2 className="font-semibold">
              {query || filter ? "No matching assets" : attached ? "No files attached" : "No assets yet"}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              {query || filter
                ? "Try another name or category."
                : attached
                  ? "Choose a company file to use here without making a copy."
                  : shared
                    ? "Upload a file to share with everyone who has company or project access."
                    : "Upload a project file or use an asset from your company."}
            </p>
            {project && scope.library === "project" && (
              <Button variant="outline" className="mt-5" onClick={() => tab("company")}>
                Browse company library
              </Button>
            )}
          </div>
            }>
            {a => (
              <button
                key={a.id}
                title={a.name}
                onClick={() => fileAction(a, "preview")}
                className={cn(
                  "w-full min-w-0 text-left text-sm transition-colors focus-visible:outline-primary",
                  grid
                    ? "flex flex-col overflow-hidden rounded-xl border hover:border-primary/50 hover:shadow-sm"
                    : "flex w-full items-center gap-3 py-3 pr-12 hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "grid place-items-center overflow-hidden bg-[#f5f6f8] [&>*]:min-h-0",
                    grid ? "aspect-[8/5] w-full grid-rows-1" : "size-14 shrink-0 grid-rows-1 rounded-md",
                  )}
                >
                  <Preview item={a} url={urls[a.id]} />
                </span>
                <span className={cn("block min-w-0 flex-1", grid && "w-full p-3")}>
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {a.category} · {sizeLabel(a.bytes)}
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {a.inBrandKit ? (
                      <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">Brand Kit</span>
                    ) : a.linked ? "Attached" : a.used ? "In use" : "Available"} · {a.origin}
                  </span>
                  {!!a.tags.length && (
                    <span className="mt-2 block truncate text-xs text-muted-foreground">
                      {a.tags.map((t) => "#" + t).join(" ")}
                    </span>
                  )}
                </span>
                {!grid && (
                  <span className="hidden pr-3 text-xs text-muted-foreground sm:block">
                    {new Date(a.created_at).toLocaleDateString()}
                  </span>
                )}
              </button>
            )}
          </AssetBrowser>
        )}
        {result && (page > 0 || result.more) && (
          <div className="mt-6 flex items-center justify-center gap-4 text-sm">
            <Button variant="outline" disabled={!page} onClick={() => reset(page - 1)}>
              Previous
            </Button>
            Page {page + 1}
            <Button variant="outline" disabled={!result.more} onClick={() => reset(page + 1)}>
              Next
            </Button>
          </div>
        )}
      </div>
      <Dialog
        open={!!item || upload}
        onOpenChange={(open) => {
          if (!open && !busy) {
            if (upload) reset()
            close()
          }
        }}
      >
        <DialogContent
          onOpenAutoFocus={(e) => {
            if (item) {
              e.preventDefault()
              const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[aria-label="File name"]')
              if (renaming && input) {
                input.focus()
                input.setSelectionRange(0, name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length)
              } else document.querySelector<HTMLElement>('[role="dialog"] h2')?.focus()
            }
          }}
          className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto bg-white"
        >
          <DialogHeader className="min-w-0 pr-6">
            <DialogTitle tabIndex={-1} className="wrap-anywhere leading-snug">
              {upload ? "Upload assets" : confirm ? "Remove this file?" : item?.name}
            </DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {shared ? "Company" : "Project"} · {owner}
            </DialogDescription>
          </DialogHeader>
          {upload && (
            <>
              <label className="grid gap-2 text-sm">
                Images, videos or documents · up to 40 MB each
                {!!files.length && <span className="break-all">{files.map(f=>f.name).join(", ")}</span>}
                <input
                  type="file"
                  disabled={!!busy}
                  multiple
                  className="w-full rounded-lg border p-2 file:mr-3 file:font-medium file:text-primary"
                  onChange={(e) => {
                    setFiles(Array.from(e.target.files ?? []))
                    setIssue("")
                  }}
                />
              </label>
              <div className="grid gap-1 text-sm">
                Category
                <SelectMenu
                  label="Upload category"
                  className="h-9"
                  value={category}
                  onChange={setCategory}
                  search={false}
                  options={[{ value: "", label: "Detect automatically" }, ...categoryOptions]}
                />
              </div>
              <label className="grid gap-1 text-sm">
                Tags
                <input
                  className={field}
                  value={tags}
                  placeholder="Separate tags with commas"
                  onChange={(e) => setTags(e.target.value)}
                />
              </label>
              {busy && <progress value={progress} max={100} className="w-full accent-primary" />}
              <Button disabled={!files.length || !!busy} onClick={() => act("upload")}>
                Upload {files.length || ""}
              </Button>
            </>
          )}
          {item &&
            (confirm ? (
              <>
                <p className="wrap-anywhere text-sm">
                  Permanently remove {item.name} from {owner}? Independent copies will remain.
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" disabled={!!busy} onClick={() => setConfirm(false)}>
                    Cancel
                  </Button>
                  <Button variant="destructive" disabled={!!busy} onClick={() => act("remove")}>
                    Remove permanently
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div
                  className={cn(
                    "grid h-48 grid-rows-1 place-items-center rounded-lg [&>*]:min-h-0",
                    dark ? "bg-slate-800" : "bg-muted",
                  )}
                >
                  <Preview item={item} url={urls[item.id]} detail />
                </div>
                {item.mime.startsWith("image/") && (
                  <button onClick={() => setDark(!dark)} className="justify-self-end text-xs underline">
                    {dark ? "Light" : "Dark"} background
                  </button>
                )}
                <div className="space-y-1 text-sm text-muted-foreground">
                  <p>
                    {item.category} · {sizeLabel(item.bytes)} ·{" "}
                    {new Date(item.created_at).toLocaleDateString()}
                  </p>
                  <p>
                    {item.origin} ·{" "}
                    {item.inBrandKit && "Company Brand Kit"}
                    {item.inBrandKit && item.used && " · "}
                    {item.linked ? "Attached to this project" : item.used ? "In use" : !item.inBrandKit && "Available"}
                  </p>
                  <p className="wrap-anywhere">{item.tags.join(", ")}</p>
                  {item.managed && manage && (item.inBrandKit || item.used) && (
                    <p className="rounded-lg bg-muted p-3">
                      Before deleting this file, {item.inBrandKit && "replace or remove it in Company Brand Kit"}
                      {item.inBrandKit && item.used && " and "}{item.used && "detach it from linked projects"}.
                    </p>
                  )}
                </div>
                {item.managed && edit && (
                  <div className="flex gap-2">
                    <input
                      aria-label="File name"
                      className={cn(field, "flex-1")}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <Button
                      variant="outline"
                      disabled={!!busy || name === item.name}
                      onClick={() => act("rename")}
                    >
                      Rename
                    </Button>
                  </div>
                )}
                {project && shared && (
                  <p className="wrap-anywhere text-sm">
                    Use the company file in {projectName} or clone an independent copy.
                  </p>
                )}
                {project && !shared && access?.publish && (
                  <p className="text-sm">Publishing shares an independent copy with company members.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {shared && project && access?.use && (
                    <Button disabled={!!busy} onClick={() => act(item.linked ? "detach" : "use")}>
                      <Link2 />
                      {item.linked ? "Detach" : "Use in project"}
                    </Button>
                  )}
                  {shared && project && access?.clone && (
                    <Button variant="outline" disabled={!!busy} onClick={() => act("clone")}>
                      <Copy />
                      Clone to Project
                    </Button>
                  )}
                  {!shared && access?.publish && (
                    <Button disabled={!!busy} onClick={() => act("publish")}>
                      <Copy />
                      Publish to Company Assets
                    </Button>
                  )}
                  <Button variant="outline" disabled={!!busy} onClick={() => act("download")}>
                    <ArrowDownToLine />
                    Download
                  </Button>
                  {item.managed && manage && (
                    <Button
                      variant="ghost"
                      className="text-primary"
                      disabled={!!busy || !!item.inBrandKit || item.used}
                      onClick={() => setConfirm(true)}
                    >
                      <Trash2 />
                      Remove
                    </Button>
                  )}
                </div>
              </>
            ))}
          {busy && (
            <span role="status" className="wrap-anywhere text-sm">
              {upload ? (progress === 100 ? "Verifying storage…" : busy) : "Working…"}
            </span>
          )}
          {issue && (
            <p className="wrap-anywhere text-sm text-primary" role="alert">
              {issue}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
