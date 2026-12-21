"use client"

import * as React from "react"
import { settingsHash } from "@/lib/release"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import { readSelectedAgentId, refreshWebsiteAgent } from "@/lib/data/website-agents"
import { readActiveWorkspaceId, WebsiteRequestError } from "@/lib/data/website-create"
import { getClient, IS_MOCK } from "@/lib/data/client"
import {
  applyAgentBundle,
  listDraftTargets,
  previewAgentBundle,
  type DraftTarget,
  type ImportPreview,
} from "@/lib/data/website-draft"
import { BUNDLE_FORMAT, BUNDLE_MAX_BYTES, BUNDLE_VERSION } from "@/lib/website-agent/import/limits"
import { Btn, Card, CardTitle, Pill, Sub } from "./ui"
import { clearHandedBundle, handedBundle } from "./bundle-handoff"
import type { WebsiteRoute } from "./routes"

type Loaded = { name: string; bytes: number; text: string }

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Import.html, made real: preview a versioned UTF-8 JSON authoring bundle
 * against one destination draft, then apply it only to the exact previewed
 * revision. The result stays unpublished; publishing is a separate action.
 */
export function DraftImportScreen({ data, go }: { data: WebsiteAgentData; go: (r: WebsiteRoute) => void }) {
  const [targets, setTargets] = React.useState<DraftTarget[]>([])
  const [loading, setLoading] = React.useState(!IS_MOCK)
  const [loadError, setLoadError] = React.useState(() =>
    IS_MOCK ? "Importing a bundle needs the signed-in app with Supabase." : "")
  const [targetKey, setTargetKey] = React.useState("")
  const [selectedAgentId, setSelectedAgentId] = React.useState<string | null>(null)
  const [file, setFile] = React.useState<Loaded | null>(null)
  const [preview, setPreview] = React.useState<ImportPreview | null>(null)
  const [applied, setApplied] = React.useState<{ result: ImportPreview; agentName: string } | null>(null)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [applying, setApplying] = React.useState(false)
  const workspaceRef = React.useRef<string | null>(null)
  const inFlight = React.useRef(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  // The destination and file that are on screen right now. A request binds its
  // completion to these, so a late result can never land under a selection the
  // operator has since changed.
  const selection = React.useRef<{ key: string; file: Loaded | null }>({ key: "", file: null })
  // Prefer the draft of the agent the portal already has open (for example the
  // copy just created), but only until the operator picks another draft. This
  // is derived, not written back from an effect.
  const preferred = targets.find((row) => row.agentId === selectedAgentId)
    ?? targets.find((row) => row.agentId === data.live?.scope.agentId)
    ?? targets[0]
  const effectiveKey = targetKey || (preferred ? `${preferred.agentId}:${preferred.versionId}` : "")
  const target = targets.find((row) => `${row.agentId}:${row.versionId}` === effectiveKey)

  React.useEffect(() => {
    selection.current = { key: effectiveKey, file }
  }, [effectiveKey, file])

  React.useEffect(() => {
    const client = getClient()
    if (!client) return
    let alive = true
    void (async () => {
      try {
        const workspaceId = await readActiveWorkspaceId(client)
        if (!alive) return
        if (!workspaceId) throw new Error("There is no active project.")
        const rows = await listDraftTargets(client, workspaceId)
        if (!alive) return
        workspaceRef.current = workspaceId
        // The copy from Duplicate is remembered synchronously; use it even
        // before the agent store has refreshed its view.
        const session = await client.auth.getSession()
        if (alive) setSelectedAgentId(readSelectedAgentId(workspaceId, session.data.session?.user.id ?? null))
        setTargets(rows)
      } catch (caught) {
        if (alive) setLoadError(caught instanceof Error ? caught.message : "The drafts could not be loaded.")
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [])

  const resetPreview = () => {
    setPreview(null)
    setApplied(null)
    setError("")
  }

  const chooseTarget = (key: string) => {
    setTargetKey(key)
    resetPreview()
  }

  const chooseFile = (event: React.ChangeEvent<HTMLInputElement>) => loadFile(event.target.files?.[0])

  const loadFile = async (chosen: File | undefined) => {
    resetPreview()
    if (!chosen) {
      setFile(null)
      return
    }
    if (chosen.size > BUNDLE_MAX_BYTES) {
      setFile(null)
      setError(`The file is ${formatBytes(chosen.size)}; the limit is ${formatBytes(BUNDLE_MAX_BYTES)}.`)
      return
    }
    try {
      const bytes = new Uint8Array(await chosen.arrayBuffer())
      let text: string
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
      } catch {
        setFile(null)
        setError("The file is not UTF-8 text.")
        return
      }
      setFile({ name: chosen.name, bytes: chosen.size, text })
    } catch {
      setFile(null)
      setError("The file could not be read.")
    }
  }

  // A bundle picked in Knowledge › Import files arrives already chosen.
  const [handed] = React.useState(handedBundle)
  React.useEffect(() => {
    if (!handed) return
    clearHandedBundle()
    void loadFile(handed)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the handed file
  }, [handed])

  const activeWorkspace = async () => {
    const client = getClient()
    if (!client) throw new Error("Importing a bundle needs the signed-in app with Supabase.")
    const workspaceId = await readActiveWorkspaceId(client)
    if (!workspaceId) throw new Error("There is no active project.")
    if (workspaceRef.current && workspaceRef.current !== workspaceId) {
      throw new Error("The active project changed. Reopen Import in the project you are working in.")
    }
    return { client, workspaceId }
  }

  const runPreview = async () => {
    if (!file || !target || inFlight.current) return
    const key = effectiveKey
    const chosen = file
    const chosenTarget = target
    inFlight.current = true
    setBusy(true)
    resetPreview()
    try {
      const { client, workspaceId } = await activeWorkspace()
      const result = await previewAgentBundle(client, { workspaceId, agentId: chosenTarget.agentId, bundle: chosen.text })
      // The controls are disabled while this runs, but never show a preview for
      // a different destination or file than the one the operator sees.
      if (selection.current.key !== key || selection.current.file !== chosen) return
      setPreview(result)
      if (result.conflicts.some((conflict) => conflict.blocking)) {
        setError("The bundle conflicts with this draft. Correct the bundle, then preview again.")
      }
    } catch (caught) {
      if (selection.current.key === key && selection.current.file === chosen) {
        setError(caught instanceof Error ? caught.message : "The bundle could not be previewed.")
      }
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const runApply = async () => {
    if (!file || !target || !preview || inFlight.current) return
    const key = effectiveKey
    const chosen = file
    const chosenTarget = target
    const agentName = chosenTarget.agentName
    inFlight.current = true
    setApplying(true)
    setError("")
    try {
      const { client, workspaceId } = await activeWorkspace()
      const result = await applyAgentBundle(client, {
        workspaceId,
        agentId: chosenTarget.agentId,
        bundle: chosen.text,
        expectedRevision: preview.draft.revision,
        expectedDigest: preview.preview_digest,
      })
      if (selection.current.key !== key || selection.current.file !== chosen) {
        setError("The destination or file changed before the result arrived. Preview again to confirm where the bundle went.")
        return
      }
      setApplied({ result, agentName })
      setPreview(null)
      // The revision changed; refresh the read model so Versions and the header
      // show the saved draft, not the pre-import one.
      await refreshWebsiteAgent()
      try {
        setTargets(await listDraftTargets(client, workspaceId))
      } catch {
        // The applied draft is already shown; a list refresh failure is not a write failure.
      }
    } catch (caught) {
      if (caught instanceof WebsiteRequestError && (caught.code === "draft_conflict" || caught.code === "preview_mismatch")) {
        setPreview(null)
        setError(`${caught.message} Preview again to review the latest draft.`)
      } else if (selection.current.key === key && selection.current.file === chosen) {
        setError(caught instanceof Error ? caught.message : "The bundle could not be applied.")
      }
    } finally {
      inFlight.current = false
      setApplying(false)
    }
  }

  const cancel = () => {
    resetPreview()
    setFile(null)
    if (fileRef.current) fileRef.current.value = ""
    go(data.live ? "overview" : "agents")
  }

  const conflicts = preview?.conflicts ?? []
  const blocking = conflicts.filter((conflict) => conflict.blocking)

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[20px] font-semibold">Import a draft bundle</h1>
          <Sub className="mt-1">
            {BUNDLE_FORMAT} v{BUNDLE_VERSION} · UTF-8 JSON · preview first, then apply to one draft. The result stays unpublished.
          </Sub>
        </div>
        <Pill tone={preview && blocking.length ? "bad" : "plain"}>
          {preview ? `${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}` : "No preview yet"}
        </Pill>
      </div>

      {loadError && <p role="alert" className="text-[13px] text-destructive">{loadError}</p>}
      {!loadError && !loading && targets.length === 0 && (
        <Card>
          <CardTitle>No unpublished draft</CardTitle>
          <Sub>
            Import only writes into an existing draft. Create an agent or duplicate a revision first; its v1 draft will appear here.
          </Sub>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => go("create")}>Create an agent</Btn>
            <Btn variant="secondary" onClick={() => go("duplicate")}>Duplicate an agent</Btn>
          </div>
        </Card>
      )}

      {targets.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Card>
            <CardTitle>Destination draft</CardTitle>
            <label htmlFor="import-target" className="text-[13px] text-muted-foreground">Draft</label>
            <select
              id="import-target"
              aria-label="Destination draft"
              value={effectiveKey}
              onChange={(event) => chooseTarget(event.target.value)}
              disabled={loading || !!loadError || busy || applying}
              className="flex h-8 items-center rounded-[10px] border border-border-strong bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-primary disabled:opacity-60"
            >
              {targets.map((row) => (
                <option key={`${row.agentId}:${row.versionId}`} value={`${row.agentId}:${row.versionId}`}>
                  {row.agentName} · draft v{row.number}
                </option>
              ))}
            </select>
            <Sub className="text-[12px]">
              The signed-in project decides the workspace. The bundle can only change this draft; its agent, site, tokens and conversations are untouched.
            </Sub>
          </Card>

          <Card>
            <CardTitle>Bundle file</CardTitle>
            <label htmlFor="import-file" className="text-[13px] text-muted-foreground">JSON file</label>
            <input
              ref={fileRef}
              id="import-file"
              type="file"
              accept=".json,application/json"
              aria-label="Bundle JSON file"
              onChange={chooseFile}
              disabled={busy || applying}
              className="block w-full text-[13px] text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border-strong file:bg-card file:px-2.5 file:py-1.5 file:text-[12.5px] file:font-medium file:text-foreground disabled:opacity-60"
            />
            <Sub className="text-[12px]">
              {file
                ? `${file.name} · ${formatBytes(file.bytes)} · UTF-8`
                : `Persona, skills and Brain items only. Up to ${formatBytes(BUNDLE_MAX_BYTES)}.`}
            </Sub>
          </Card>
        </div>
      )}

      {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}

      {preview && !preview.can_write && (
        <p role="status" className="rounded-[10px] bg-warning-soft px-3 py-2 text-[13px] text-warning">
          You have view-only access to this project. An owner, admin or member must apply the bundle; this preview has not changed the draft.
        </p>
      )}

      {applied && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Applied to {applied.agentName} · draft v{applied.result.draft.number}</CardTitle>
            <Pill tone="ok">Draft · not published</Pill>
          </div>
          <Sub>
            Revision {applied.result.draft.revision.slice(0, 8)} now holds the bundle. Publishing is a separate confirmation in Versions, so the live agent did not change.
          </Sub>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => go("versions")}>Open Versions</Btn>
            <Btn variant="secondary" onClick={() => { setApplied(null); setFile(null); if (fileRef.current) fileRef.current.value = "" }}>Import another bundle</Btn>
          </div>
        </Card>
      )}

      {preview && (
        <>
          <Sub className="text-[12px]">
            Preview for {target?.agentName ?? "the selected draft"} · draft v{preview.draft.number} · revision {preview.draft.revision.slice(0, 8)}
          </Sub>
          {preview.draft.liveVersionId && (
            <Sub className="text-[12px]">
              This agent is live. Applying writes only this draft; the published version and its snapshot stay as they are.
            </Sub>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card className="gap-0.5 p-3">
              <div className="text-[20px] font-semibold">{preview.changes.skills.added.length + preview.changes.skills.changed.length}</div>
              <Sub className="text-[12px]">skills to add or change</Sub>
            </Card>
            <Card className="gap-0.5 p-3">
              <div className="text-[20px] font-semibold">{preview.changes.brain.added.length + preview.changes.brain.changed.length}</div>
              <Sub className="text-[12px]">Brain items to add or change</Sub>
            </Card>
            <Card className="gap-0.5 p-3">
              <div className="text-[20px] font-semibold">{preview.changes.persona.changed ? "Yes" : "No"}</div>
              <Sub className="text-[12px]">persona replaced</Sub>
            </Card>
            <Card className="gap-0.5 p-3">
              <div className="text-[20px] font-semibold">{blocking.length}</div>
              <Sub className="text-[12px]">blocking conflicts</Sub>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <CardTitle>What will change</CardTitle>
              {preview.changes.persona.changed && <Sub>Persona will be replaced from the bundle.</Sub>}
              {preview.changes.skills.added.length > 0 && <Sub>Skills added: {preview.changes.skills.added.join(", ")}</Sub>}
              {preview.changes.skills.changed.length > 0 && <Sub>Skills changed: {preview.changes.skills.changed.join(", ")}</Sub>}
              {preview.changes.skills.unchanged.length > 0 && <Sub>{preview.changes.skills.unchanged.length} skill(s) already match and stay as they are.</Sub>}
              {preview.changes.brain.added.length > 0 && (
                <Sub>Brain items added: {preview.changes.brain.added.map((item) => item.title).join(", ")}</Sub>
              )}
              {preview.changes.brain.changed.length > 0 && (
                <Sub>Brain items changed: {preview.changes.brain.changed.map((item) => item.title).join(", ")}</Sub>
              )}
              {preview.changes.brain.unchanged > 0 && <Sub>{preview.changes.brain.unchanged} Brain item(s) already match.</Sub>}
              {!preview.changes.persona.changed && preview.changes.skills.added.length + preview.changes.skills.changed.length
                + preview.changes.brain.added.length + preview.changes.brain.changed.length === 0 && (
                <Sub>The draft already matches this bundle. Applying would record no new content.</Sub>
              )}
            </Card>
            <Card>
              <CardTitle>Conflicts and warnings</CardTitle>
              {conflicts.length === 0 && preview.warnings.length === 0 && <Sub>No conflicts or warnings.</Sub>}
              {conflicts.map((conflict, index) => (
                <div key={`${conflict.kind}-${conflict.id ?? conflict.title ?? index}`}
                  className={`rounded-[10px] px-3 py-2.5 ${conflict.blocking ? "bg-danger-soft" : "bg-warning-soft"}`}>
                  <div className={`text-[13px] font-semibold ${conflict.blocking ? "text-destructive" : "text-warning"}`}>
                    {conflict.blocking ? "Blocking conflict" : "Conflict"}
                  </div>
                  <Sub className="text-[12.5px]">{conflict.message}</Sub>
                </div>
              ))}
              {preview.warnings.map((warning, index) => (
                <div key={`${warning}-${index}`} className="rounded-[10px] bg-warning-soft px-3 py-2.5">
                  <div className="text-[13px] font-semibold text-warning">Authoring warning</div>
                  <Sub className="text-[12.5px]">{warning}</Sub>
                </div>
              ))}
            </Card>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Btn onClick={runPreview} disabled={!file || !target || busy || applying}>
          {busy && !applying ? "Previewing…" : preview ? "Preview again" : "Preview import"}
        </Btn>
        {preview && (
          <Btn onClick={runApply} disabled={!preview.can_apply || !preview.can_write || applying}>
            {applying ? "Applying…" : `Apply to draft v${preview.draft.number}`}
          </Btn>
        )}
        <Btn variant="secondary" onClick={cancel} disabled={applying}>Cancel</Btn>
        <Sub className="text-[12px]">MCP endpoint and keys: <a className="underline" href={settingsHash("ai-tools")}>Project settings › AI tools</a></Sub>
      </div>
    </>
  )
}