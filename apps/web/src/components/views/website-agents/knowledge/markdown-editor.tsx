"use client"

// The in-place document editor (TipTap + its markdown extension). It is a
// separate chunk: knowledge.tsx lazy-loads it the first time someone edits,
// so reading knowledge only costs react-markdown.
//
// Safety: content goes in and out as markdown. Raw HTML in a body is parsed by
// an inert DOMParser into the editor's schema (no images, no scripts, no
// attributes beyond a link's href), and links are limited to http(s)/mailto.

import * as React from "react"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Markdown } from "@tiptap/markdown"
import {
  BoldIcon, Heading2Icon, Heading3Icon, ItalicIcon, LinkIcon, ListIcon, ListOrderedIcon, Redo2Icon, Undo2Icon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { plainUrlLinks, safeHref } from "./logic"
import { DOC_PROSE } from "./markdown-view"

export type MarkdownEditorProps = {
  /** The starting markdown. Remount (change `key`) to load other text. */
  value: string
  onChange: (markdown: string) => void
  label: string
  placeholder?: string
  /** Where the caret goes when the editor opens: the end, or the point the person clicked in the read view. */
  focusAt?: "end" | { x: number; y: number }
  readOnly?: boolean
}

export default function MarkdownEditor({ value, onChange, label, placeholder, focusAt, readOnly }: MarkdownEditorProps) {
  const onChangeRef = React.useRef(onChange)
  React.useLayoutEffect(() => { onChangeRef.current = onChange })
  // The stored text and how the editor writes it back before any edit. Text the
  // person did not change goes out exactly as it came in (the editor may write
  // the same content another way, e.g. other list markers or escapes).
  const original = React.useRef({ stored: value, rewritten: null as string | null })
  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    autofocus: false,
    content: value,
    contentType: "markdown",
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          protocols: ["http", "https", "mailto"],
          isAllowedUri: (url) => !!safeHref(url),
          HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
        },
      }),
      Markdown,
    ],
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        class: cn(DOC_PROSE, "min-h-[220px] outline-none"),
      },
    },
    onCreate: ({ editor }) => { original.current.rewritten = plainUrlLinks(editor.getMarkdown()) },
    onUpdate: ({ editor }) => {
      const markdown = plainUrlLinks(editor.getMarkdown())
      onChangeRef.current(markdown === original.current.rewritten ? original.current.stored : markdown)
    },
  })

  // The caret lands where the person clicked (the read view has the same layout), so nothing jumps.
  React.useEffect(() => {
    if (!editor || !focusAt) return
    if (focusAt === "end") {
      editor.commands.focus("end")
      return
    }
    const hit = editor.view.posAtCoords({ left: focusAt.x, top: focusAt.y })
    editor.chain().setTextSelection(hit?.pos ?? editor.state.doc.content.size).focus(undefined, { scrollIntoView: false }).run()
  // Only when the editor is created.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  const empty = useEditorState({ editor, selector: ({ editor }) => editor?.isEmpty ?? true })

  return (
    <div className="flex min-h-0 flex-col">
      {!readOnly && <Toolbar editor={editor} />}
      <div className="relative pt-3">
        {empty && placeholder && (
          <p aria-hidden className="pointer-events-none absolute top-3 left-0 text-[15px] leading-[1.65] text-faint">{placeholder}</p>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      h2: !!editor?.isActive("heading", { level: 2 }),
      h3: !!editor?.isActive("heading", { level: 3 }),
      bold: !!editor?.isActive("bold"),
      italic: !!editor?.isActive("italic"),
      bullet: !!editor?.isActive("bulletList"),
      ordered: !!editor?.isActive("orderedList"),
      link: !!editor?.isActive("link"),
      canUndo: !!editor?.can().undo(),
      canRedo: !!editor?.can().redo(),
    }),
  })
  const [linking, setLinking] = React.useState(false)
  const [url, setUrl] = React.useState("")
  const [linkError, setLinkError] = React.useState("")
  if (!editor || !active) return <div className="h-10 border-b" />
  const chain = () => editor.chain().focus()

  const openLink = () => {
    setUrl(editor.getAttributes("link").href ?? "")
    setLinkError("")
    setLinking(true)
  }
  const applyLink = () => {
    const value = url.trim()
    if (!value) {
      chain().extendMarkRange("link").unsetLink().run()
      setLinking(false)
      return
    }
    const href = safeHref(/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(value) ? `mailto:${value}` : /^(https?:|mailto:)/i.test(value) ? value : `https://${value}`)
    if (!href) {
      setLinkError("Use a web address (https://…) or an email.")
      return
    }
    chain().extendMarkRange("link").setLink({ href }).run()
    setLinking(false)
  }

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 -mx-1 flex min-h-10 flex-wrap items-center gap-0.5 border-b bg-card px-1 py-1">
      <Tool label="Heading" active={active.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}><Heading2Icon /></Tool>
      <Tool label="Subheading" active={active.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}><Heading3Icon /></Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool label="Bold" shortcut="⌘B" active={active.bold} onClick={() => chain().toggleBold().run()}><BoldIcon /></Tool>
      <Tool label="Italic" shortcut="⌘I" active={active.italic} onClick={() => chain().toggleItalic().run()}><ItalicIcon /></Tool>
      <Tool label="Link" active={active.link || linking} onClick={openLink}><LinkIcon /></Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool label="Bulleted list" active={active.bullet} onClick={() => chain().toggleBulletList().run()}><ListIcon /></Tool>
      <Tool label="Numbered list" active={active.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrderedIcon /></Tool>
      <span className="flex-1" />
      <Tool label="Undo" shortcut="⌘Z" disabled={!active.canUndo} onClick={() => chain().undo().run()}><Undo2Icon /></Tool>
      <Tool label="Redo" shortcut="⇧⌘Z" disabled={!active.canRedo} onClick={() => chain().redo().run()}><Redo2Icon /></Tool>
      {linking && (
        <form
          className="flex w-full items-center gap-2 pt-1"
          onSubmit={(event) => { event.preventDefault(); applyLink() }}
        >
          <input
            autoFocus
            value={url}
            onChange={(event) => { setUrl(event.target.value); setLinkError("") }}
            onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setLinking(false); editor.commands.focus() } }}
            aria-label="Link address"
            aria-invalid={!!linkError}
            placeholder="https://… or an email"
            className="h-9 min-w-0 flex-1 rounded-lg border px-2.5 text-[13.5px] outline-none focus:border-primary"
          />
          <button type="submit" className="h-9 rounded-lg bg-primary px-3 text-[13px] font-medium text-white hover:bg-primary-hover">
            {url.trim() ? "Apply" : "Remove link"}
          </button>
          <button type="button" onClick={() => setLinking(false)} className="h-9 rounded-lg px-2 text-[13px] text-muted-foreground hover:bg-accent">Cancel</button>
          {linkError && <span role="alert" className="basis-full text-[12px] text-destructive">{linkError}</span>}
        </form>
      )}
    </div>
  )
}

function Tool({ label, shortcut, active, disabled, onClick, children }: {
  label: string
  shortcut?: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 [&_svg]:size-4",
        active && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary",
      )}
    >
      {children}
    </button>
  )
}
