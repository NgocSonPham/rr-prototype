import { TREND_THREAD } from "../content-os/editorial"
import { loadContentItems } from "../content-os/content-store"
import { sourceThread, DEMO_PAGE, LAUNCH_PLAN_MD, THREAD_BOOK2_ID, THREAD_ORG_ID } from "../mock/demo-assistant"
import { FileError, type FileScope, type FileVersion } from "./types"

const shortlist = `# Top 5 AI & Transformation Trends Shortlist

Scout’s research brief for **The Ten Commandments for the AI Age**. Rank ideas by usefulness to readers, not just reach.

1. **Human judgment in automated work** — Open with San’s story about a decision he would never delegate. Ask LinkedIn readers where they draw the line.
2. **The productivity myth** — A Facebook card contrasts generating more output with reclaiming an hour for family.
3. **Evidence before confidence** — A carousel walks through checking a source, spotting a missing assumption and asking a colleague.
4. **Redesigning a role** — A short video follows a manager who replaces a weekly status meeting with a written brief.
5. **A ten-minute reading ritual** — Invite newsletter readers to test one AI claim each morning.

Invite readers to workoptional.ai/book for the 23 February 2027 launch. Credit San Eng, Dr. Felix Arndt and Alvin Foo. Net proceeds go to charity.`

type Entry = { meta: FileVersion; data: Blob | string; url?: string }
const threads = new Map<string, Map<string, Entry>>()
const blobs = new Map<string, Blob>()
export const demoBlob = (url: string) => blobs.get(url)

export function demoFiles(scope: FileScope) {
  const key = JSON.stringify([scope.org, scope.project, scope.thread])
  const entries = threads.get(key) ?? new Map<string, Entry>()
  function add(id: string, name: string, mime: string, data: Blob | string, size: number, message: string | null, parent?: string) {
    const previous = parent ? entries.get(parent)?.meta : undefined
    if (parent && !previous) throw new FileError(404, "Previous revision unavailable")
    const version = (previous?.version ?? 0) + 1
    const file = previous?.file ?? id
    const revision = id + "-v" + version
    const meta: FileVersion = {
      file, revision, version, parent: parent ?? null, name, mime: mime || "application/octet-stream",
      size, sha256:"demo", source:message === null ? "input" : "output", message, created:new Date().toISOString(),
    }
    entries.set(revision, { meta, data })
    return meta
  }
  if (!threads.has(key)) {
    threads.set(key, entries)
    if ([THREAD_BOOK2_ID, THREAD_ORG_ID, TREND_THREAD].includes(scope.thread)) {
      for (const [name,size] of [["book2-cover.jpg",106767],["authors-meet.jpg",108073],["logo-wave.png",7637]] as const) {
        add(name,name,name.endsWith(".png")?"image/png":"image/jpeg","/demo/workoptional/"+name,size,null)
      }
    }
    function output(name:string, text:string, message:string) {
      const data = new Blob([text], {type:name.endsWith(".html")?"text/html":"text/markdown"})
      add(name,name,data.type,data,data.size,message)
    }
    if (scope.thread===THREAD_BOOK2_ID || scope.thread===TREND_THREAD) {
      const trend = scope.thread===TREND_THREAD
      output("Book 2 Launch Plan — The Ten Commandments for the AI Age.md",LAUNCH_PLAN_MD,trend ? "turn-trend-engine" : "turn-book2-1")
      output("workoptional-book-launch-page.html",DEMO_PAGE,trend ? "turn-trend-engine" : "turn-book2-2")
    }
    if (scope.thread===TREND_THREAD) output("Top 5 AI & Transformation Trends Shortlist.md",shortlist,"turn-trend-research")
  }
  return {
    async list() {
      {
        const message = scope.thread===THREAD_ORG_ID ? "turn-org-posts" : scope.thread===TREND_THREAD ? "turn-trend-engine" : "turn-book2-posts"
        for (const post of loadContentItems("workoptional-ai","workoptional-book-2","The Ten Commandments for the AI Age")) {
          if (sourceThread(post)!==scope.thread) continue
          const id = "post-"+post.id
          const data = new Blob(["# "+post.title+"\n\n"+post.platform+" · WorkOptional.ai\n\n"+post.copy],{type:"text/markdown"})
          add(id,post.title+(post.turnId?" · "+post.platform:"")+".md",data.type,data,data.size,post.turnId??message)
        }
      }
      const versions = [...entries.values()].map(e=>e.meta)
      const current = [...new Map(versions.map(v=>[v.file,v])).values()]
      return { inputs:current.filter(v=>v.source==="input"), outputs:current.filter(v=>v.source==="output"), versions, bindings:[] }
    },
    async upload(file:File,id:string) { return add(id,file.name,file.type,file,file.size,null) },
    async save(file:File,id:string,message:string,parent?:string) { return add(id,file.name,file.type,file,file.size,message,parent) },
    async link(revision:string) {
      const entry = entries.get(revision)
      if (!entry) throw new FileError(404,"File unavailable")
      if (!entry.url) {
        if (typeof entry.data==="string") entry.url = entry.data
        else {
          entry.url = URL.createObjectURL(entry.data)
          blobs.set(entry.url,entry.data)
        }
      }
      return {url:entry.url,expires:Date.now()+3600000}
    },
    async remove(file:string) {
      for (const [key, entry] of entries) if (entry.meta.file===file) {
        if (entry.url && blobs.delete(entry.url)) URL.revokeObjectURL(entry.url)
        entries.delete(key)
      }
    },
  }
}
