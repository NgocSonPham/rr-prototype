"use client"

import * as React from "react"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { createNeuralTissue } from "./neural-tissue"
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import { PauseIcon, PlayIcon, RotateCcwIcon, SearchIcon, XIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import {
  matchesBrainGraphFilter,
  type BrainGraphFilter,
  type BrainGraphModel,
  type BrainGraphNode,
} from "./company-brain-graph"

export type CompanyBrain3DCanvasProps = {
  graph: BrainGraphModel
  selectedNodeId: string
  onSelectNode: (nodeId: string) => void
  filter: BrainGraphFilter
  onFilterChange: (filter: BrainGraphFilter) => void
  searchQuery: string
  onSearchChange: (q: string) => void
}

const FILTER_CHIPS: ReadonlyArray<{ id: BrainGraphFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "public", label: "Public (Coco)" },
  { id: "internal", label: "Internal" },
  { id: "pending", label: "Pending" },
  { id: "agents", label: "Agents" },
  { id: "projects", label: "Projects" },
]

const LEGEND_ITEMS = [
  { label: "Core", color: "#e11d48" },
  { label: "Sources", color: "#3b82f6" },
  { label: "Rules", color: "#10b981" },
  { label: "Agents", color: "#8b5cf6" },
  { label: "Projects", color: "#06b6d4" },
] as const

type ScreenLabel = {
  id: string
  label: string
  colorHex: string
  x: number
  y: number
  selected: boolean
}

function hexToInt(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x94a3b8
}

function InteractiveNodeFallback({
  graph,
  selectedNodeId,
  onSelectNode,
  filter,
  searchQuery,
}: {
  graph: BrainGraphModel
  selectedNodeId: string
  onSelectNode: (id: string) => void
  filter: BrainGraphFilter
  searchQuery: string
}) {
  const matches = graph.nodes.filter((node) => matchesBrainGraphFilter(node, filter, searchQuery))
  return (
    <div
      data-testid="company-brain-3d-fallback"
      className="absolute inset-x-3 top-32 bottom-20 grid auto-rows-min grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-2 overflow-y-auto p-1"
    >
      {matches.length === 0 && <p className="text-sm text-slate-300">No matching nodes</p>}
      {matches.map((node) => {
        const selected = node.id === selectedNodeId
        return (
          <button
            key={node.id}
            type="button"
            data-testid={`brain-node-btn-${node.id}`}
            onClick={() => onSelectNode(node.id)}
            aria-pressed={selected}
            className={cn(
              "min-w-0 cursor-pointer rounded-lg border px-2 py-3 text-left text-[11px] font-medium whitespace-nowrap text-slate-100 backdrop-blur-md transition-all",
              selected
                ? "z-20 border-white/50 bg-slate-900/95 shadow-lg"
                : "z-10 border-white/15 bg-slate-950/75 hover:border-white/35",
            )}
          >
            <span className="flex items-center gap-1.5" title={node.label}>
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: node.colorHex }}
                aria-hidden="true"
              />
              <span className="truncate">{node.label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export default function CompanyBrain3DCanvas({
  graph,
  selectedNodeId,
  onSelectNode,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
}: CompanyBrain3DCanvasProps) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const [webglFailed, setWebglFailed] = React.useState(false)
  const [autoRotate, setAutoRotate] = React.useState(true)
  const [labels, setLabels] = React.useState<ScreenLabel[]>([])

  // Latest props synced to animation loop via refs so WebGL context stays alive across selections/filters
  const selectedRef = React.useRef(selectedNodeId)
  const filterRef = React.useRef(filter)
  const queryRef = React.useRef(searchQuery)
  const autoRotateRef = React.useRef(autoRotate)
  const onSelectRef = React.useRef(onSelectNode)
  const flyToRef = React.useRef<((nodeId: string) => void) | null>(null)
  const resetViewRef = React.useRef<(() => void) | null>(null)

  React.useEffect(() => {
    selectedRef.current = selectedNodeId
    flyToRef.current?.(selectedNodeId)
  }, [selectedNodeId])

  React.useEffect(() => {
    filterRef.current = filter
  }, [filter])

  React.useEffect(() => {
    queryRef.current = searchQuery
  }, [searchQuery])

  React.useEffect(() => {
    autoRotateRef.current = autoRotate
  }, [autoRotate])

  React.useEffect(() => {
    onSelectRef.current = onSelectNode
  }, [onSelectNode])

  React.useEffect(() => {
    const host = hostRef.current
    if (!host || webglFailed) return

    let renderer: THREE.WebGLRenderer | null = null
    let composer: EffectComposer | null = null
    let controls: OrbitControls | null = null
    let bgTexture: THREE.CanvasTexture | null = null
    let frameId = 0
    let disposed = false
    const scene = new THREE.Scene()
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const motionFrame = reduced ? requestAnimationFrame(() => setAutoRotate(false)) : 0

    try {
      const width = Math.max(host.clientWidth, 320)
      const height = Math.max(host.clientHeight, 320)

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      renderer.setSize(width, height)
      renderer.setClearColor(0x0b1120, 1)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.18
      host.innerHTML = ""
      host.appendChild(renderer.domElement)

      const bgCanvas = document.createElement("canvas")
      bgCanvas.width = 512
      bgCanvas.height = 512
      const bgCtx = bgCanvas.getContext("2d")
      if (bgCtx) {
        const grad = bgCtx.createRadialGradient(256, 232, 16, 256, 256, 360)
        grad.addColorStop(0, "#070f21")
        grad.addColorStop(0.55, "#030712")
        grad.addColorStop(1, "#010308")
        bgCtx.fillStyle = grad
        bgCtx.fillRect(0, 0, 512, 512)

        // Subtle crimson core nebula glow & cool indigo rim depth
        const coreGlow = bgCtx.createRadialGradient(256, 256, 4, 256, 256, 170)
        coreGlow.addColorStop(0, "rgba(180, 20, 56, 0.05)")
        coreGlow.addColorStop(0.55, "rgba(38, 130, 210, 0.025)")
        coreGlow.addColorStop(1, "rgba(1, 3, 8, 0)")
        bgCtx.fillStyle = coreGlow
        bgCtx.fillRect(0, 0, 512, 512)

        bgTexture = new THREE.CanvasTexture(bgCanvas)
        bgTexture.colorSpace = THREE.NoColorSpace
        scene.background = bgTexture
      } else {
        scene.background = new THREE.Color(0x0b1120)
      }
      scene.fog = new THREE.FogExp2(0x0b1120, 0.0014)

      const camera = new THREE.PerspectiveCamera(44, width / height, 1, 1200)
      const home = () => new THREE.Vector3(0.16, 0.35, 1).normalize()
        .multiplyScalar(Math.max(265, 270 / camera.aspect))
      camera.position.copy(home())

      composer = new EffectComposer(renderer)
      composer.addPass(new RenderPass(scene, camera))
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.82,
        0.5,
        0.38,
      )
      composer.addPass(bloomPass)
      composer.addPass(new OutputPass())

      controls = new OrbitControls(camera, renderer.domElement)
      controls.enableDamping = true
      controls.dampingFactor = 0.06
      controls.minDistance = 80
      controls.maxDistance = Math.max(420, home().length() * 1.4)
      controls.autoRotate = autoRotateRef.current
      controls.autoRotateSpeed = 0.38

      scene.add(createNeuralTissue())
      scene.add(new THREE.HemisphereLight(0xeaf7ff, 0x3854ad, 1.5))
      const keyLight = new THREE.DirectionalLight(0xffffff, 3)
      keyLight.position.set(2, 3, 4)
      scene.add(keyLight)

      const graphGroup = new THREE.Group()
      scene.add(graphGroup)

      type NodeEntry = {
        node: BrainGraphNode
        group: THREE.Group
        mesh: THREE.Mesh
        mat: THREE.MeshStandardMaterial
        branches: THREE.LineBasicMaterial
        matched: boolean
      }

      const nodeMap = new Map<string, NodeEntry>()
      const clickableMeshes: THREE.Mesh[] = []

      graph.nodes.forEach((n, idx) => {
        const group = new THREE.Group()
        group.position.set(n.position[0], n.position[1], n.position[2])
        const col = hexToInt(n.colorHex)

        const geo = new THREE.SphereGeometry(n.radius * 0.63, 20, 16)
        const mat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: n.kind === "company_core" ? 0.78 : 0.48,
          roughness: 0.22,
          metalness: 0.3,
          transparent: true,
          opacity: 0.96,
        })
        const mesh = new THREE.Mesh(geo, mat)
        mesh.userData = { nodeId: n.id }
        group.add(mesh)
        clickableMeshes.push(mesh)

        // Local dendrites taper into short forks around each cell body.
        const twigs: THREE.Vector3[] = []
        for (let i = 0; i < 18; i++) {
          const direction = new THREE.Vector3().setFromSphericalCoords(
            n.radius, Math.acos(1 - (i + 0.5) / 9), i * 2.4 + idx,
          )
          const elbow = direction.clone().multiplyScalar(1.1)
          const tip = direction.clone().multiplyScalar(1.6 + 0.6 * Math.sin(i + idx))
          const fork = tip.clone().add(new THREE.Vector3(Math.sin(i), Math.cos(i), 0).multiplyScalar(3))
          twigs.push(new THREE.Vector3(), elbow, elbow, tip, elbow, fork)
        }
        const branches = new THREE.LineBasicMaterial({
          color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        })
        group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(twigs), branches))
        graphGroup.add(group)
        nodeMap.set(n.id, { node: n, group, mesh, mat, branches, matched: true })
      })

      type EdgeEntry = {
        from: string
        to: string
        mat: THREE.LineBasicMaterial
        curve: THREE.CubicBezierCurve3
        pulse: THREE.Mesh
        pMat: THREE.MeshBasicMaterial
        speed: number
        offset: number
      }

      const edgeEntries: EdgeEntry[] = []
      graph.edges.forEach((edge, idx) => {
        const a = nodeMap.get(edge.from)
        const b = nodeMap.get(edge.to)
        if (!a || !b) return
        const p1 = a.group.position.clone()
        const p2 = b.group.position.clone()
        const bend = new THREE.Vector3(Math.sin(idx), Math.cos(idx * 2), Math.sin(idx * 3))
          .multiplyScalar(Math.min(18, p1.distanceTo(p2) * 0.32))
        const curve = new THREE.CubicBezierCurve3(
          p1, p1.clone().lerp(p2, 0.32).add(bend), p2.clone().lerp(p1, 0.32).sub(bend), p2,
        )
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(26))
        const edgeCol = edge.tone === "public" ? 0x60bbff : edge.tone === "project" ? 0x39e4ef : 0xa799ff
        const mat = new THREE.LineBasicMaterial({ color: edgeCol, transparent: true, opacity: 0.26 })
        graphGroup.add(new THREE.Line(geo, mat))

        const pMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0 })
        const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), pMat)
        graphGroup.add(pulse)

        edgeEntries.push({
          from: edge.from,
          to: edge.to,
          mat,
          curve,
          pulse,
          pMat,
          speed: 0.22 + (idx % 5) * 0.03,
          offset: (idx * 0.17) % 1,
        })
      })

      // Smooth Camera Fly-To
      let camAnim: {
        startPos: THREE.Vector3
        endPos: THREE.Vector3
        startLook: THREE.Vector3
        endLook: THREE.Vector3
        t: number
      } | null = null

      const flyTo = (nodeId: string) => {
        const entry = nodeMap.get(nodeId)
        if (!entry || !controls) return
        const target = entry.group.position.clone()
        const dir = camera.position.clone().sub(controls.target).normalize()
        const endPos = nodeId === "company_core" ? home() : target.clone().addScaledVector(dir, 142)
        camAnim = {
          startPos: camera.position.clone(),
          endPos,
          startLook: controls.target.clone(),
          endLook: target,
          t: 0,
        }
      }
      flyToRef.current = flyTo

      resetViewRef.current = () => {
        if (!controls) return
        camAnim = {
          startPos: camera.position.clone(),
          endPos: home(),
          startLook: controls.target.clone(),
          endLook: new THREE.Vector3(0, 0, 0),
          t: 0,
        }
      }

      // Raycasting hover & click
      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()
      let hoverId: string | null = null
      let downPos = { x: 0, y: 0 }

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY }
        camAnim = null
        if (autoRotateRef.current) {
          autoRotateRef.current = false
          setAutoRotate(false)
        }
      }

      const onPointerMove = (e: PointerEvent) => {
        if (!renderer) return
        const rect = renderer.domElement.getBoundingClientRect()
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hit = raycaster.intersectObjects(clickableMeshes, false)
          .find(({ object }) => nodeMap.get(object.userData.nodeId)?.matched)
        hoverId = hit?.object.userData.nodeId ?? null
        host.style.cursor = hoverId ? "pointer" : "grab"
      }

      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return
        onPointerMove(e)
        if (hoverId) {
          onSelectRef.current(hoverId)
        }
      }

      renderer.domElement.addEventListener("pointerdown", onPointerDown)
      renderer.domElement.addEventListener("pointermove", onPointerMove)
      renderer.domElement.addEventListener("pointerup", onPointerUp)

      // ResizeObserver for smooth ResizableSplitPane dragging
      const ro = new ResizeObserver(() => {
        if (!host || !renderer || !composer) return
        const w = Math.max(host.clientWidth, 160)
        const h = Math.max(host.clientHeight, 160)
        const overview = controls && controls.target.lengthSq() < 0.01 &&
          Math.abs(camera.position.length() - home().length()) < 1
        camera.aspect = w / h
        if (controls) controls.maxDistance = Math.max(420, home().length() * 1.4)
        if (overview) camera.position.setLength(home().length())
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
        composer.setSize(w, h)
      })
      ro.observe(host)

      let lastLabelSync = 0
      let lastTime = performance.now()
      let elapsed = 0

      const animate = () => {
        if (disposed) return
        frameId = window.requestAnimationFrame(animate)
        const time = performance.now()
        const delta = Math.min(0.1, (time - lastTime) / 1000)
        lastTime = time
        if (document.hidden) return
        if (!reduced) elapsed += delta

        if (controls) {
          controls.autoRotate = autoRotateRef.current
          if (camAnim) {
            camAnim.t = Math.min(1, reduced ? 1 : camAnim.t + delta * 1.6)
            const ease = 1 - Math.pow(1 - camAnim.t, 3)
            camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease)
            controls.target.lerpVectors(camAnim.startLook, camAnim.endLook, ease)
            if (camAnim.t >= 1) camAnim = null
          }
          controls.update(delta)
        }

        const sel = selectedRef.current
        const curFilter = filterRef.current
        const curQuery = queryRef.current

        const neighborSet = new Set<string>([sel])
        for (const e of edgeEntries) {
          if (e.from === sel) neighborSet.add(e.to)
          if (e.to === sel) neighborSet.add(e.from)
        }

        // Update nodes
        nodeMap.forEach((entry) => {
          const matched = matchesBrainGraphFilter(entry.node, curFilter, curQuery)
          const isSel = entry.node.id === sel
          const isHover = entry.node.id === hoverId
          const isNeighbor = neighborSet.has(entry.node.id)

          entry.matched = matched
          entry.branches.opacity = matched ? (isSel || isHover ? 0.92 : 0.48) : 0.04
          const pulseBoost = entry.node.pulse ? 0.16 * Math.sin(elapsed * 3.2) : 0
          entry.mat.opacity = matched ? (isSel || isHover || isNeighbor ? 0.98 : 0.78) : 0.14
          entry.mat.emissiveIntensity = isSel || isHover ? 0.85 : (entry.node.kind === "company_core" ? 0.65 : 0.36) + pulseBoost
          const targetScale = isSel ? 1.18 : isHover ? 1.1 : 1
          entry.mesh.scale.setScalar(THREE.MathUtils.damp(entry.mesh.scale.x, targetScale, 10, delta))
        })

        // Update edges & pulses
        for (const edge of edgeEntries) {
          const touchesSel = edge.from === sel || edge.to === sel
          const visible = nodeMap.get(edge.from)?.matched && nodeMap.get(edge.to)?.matched
          edge.mat.opacity = visible ? (touchesSel ? 0.76 : 0.26) : 0.035
          edge.pulse.visible = Boolean(visible && touchesSel && !reduced)
          if (edge.pulse.visible) {
            const u = (elapsed * edge.speed + edge.offset) % 1
            edge.curve.getPointAt(u, edge.pulse.position)
            edge.pMat.opacity = 0.85
          } else {
            edge.pMat.opacity = 0
          }
        }

        composer?.render()

        // Throttle React label projection updates (~15 fps) with screen-space collision culling
        const now = performance.now()
        if (now - lastLabelSync > 65) {
          lastLabelSync = now
          const w = host.clientWidth
          const h = host.clientHeight
          const priorityIds: string[] = []
          if (hoverId) priorityIds.push(hoverId)
          if (sel && !priorityIds.includes(sel)) priorityIds.push(sel)
          if (!priorityIds.includes("company_core")) priorityIds.push("company_core")

          const rest = [...nodeMap.values()]
            .filter((e) => !priorityIds.includes(e.node.id) && matchesBrainGraphFilter(e.node, curFilter, curQuery))
            .map((e) => ({
              id: e.node.id,
              dist: e.group.position.distanceTo(camera.position),
            }))
            .sort((a, b) => a.dist - b.dist)
            .slice(0, 6)
            .map((r) => r.id)

          const ordered = [...priorityIds, ...rest]
          const placed: ScreenLabel[] = []
          for (const id of ordered) {
            const entry = nodeMap.get(id)
            if (!entry || !entry.matched) continue
            const proj = entry.group.position.clone().project(camera)
            if (proj.z > 1 || proj.z < -1) continue
            const sx = (proj.x * 0.5 + 0.5) * w
            const sy = (-proj.y * 0.5 + 0.5) * h
            if (sx < 12 || sx > w - 12 || sy < (w < 660 ? 120 : 92) || sy > h - 64) continue
            const x = Math.max(78, Math.min(w - 78, sx))
            if (placed.some((p) => Math.abs(p.x - x) < 158 && Math.abs(p.y - sy) < 32)) {
              continue
            }
            placed.push({
              id,
              label: entry.node.label,
              colorHex: entry.node.colorHex,
              x,
              y: sy,
              selected: id === sel,
            })
          }
          setLabels((previous) => previous.length === placed.length && previous.every((label, i) => {
            const next = placed[i]!
            return label.id === next.id && label.selected === next.selected && label.label === next.label &&
              label.colorHex === next.colorHex && label.x === next.x && label.y === next.y
          }) ? previous : placed)
        }
      }

      const onLoss = () => {
        disposed = true
        setWebglFailed(true)
      }
      renderer.domElement.addEventListener("webglcontextlost", onLoss)
      animate()

      return () => {
        disposed = true
        window.cancelAnimationFrame(motionFrame)
        window.cancelAnimationFrame(frameId)
        ro.disconnect()
        renderer?.domElement.removeEventListener("webglcontextlost", onLoss)
        renderer?.domElement.removeEventListener("pointerdown", onPointerDown)
        renderer?.domElement.removeEventListener("pointermove", onPointerMove)
        renderer?.domElement.removeEventListener("pointerup", onPointerUp)
        controls?.dispose()
        composer?.passes.forEach((pass) => pass.dispose())
        composer?.dispose()
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
            object.geometry.dispose()
            object.material.dispose()
          }
        })
        renderer?.domElement.remove()
        bgTexture?.dispose()
        renderer?.dispose()
        flyToRef.current = null
        resetViewRef.current = null
      }
    } catch {
      const rafId = window.requestAnimationFrame(() => setWebglFailed(true))
      return () => {
        window.cancelAnimationFrame(motionFrame)
        window.cancelAnimationFrame(frameId)
        window.cancelAnimationFrame(rafId)
        renderer?.dispose()
      }
    }
  }, [graph, webglFailed])

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchQuery.trim()) {
      const matches = graph.nodes.filter((n) => matchesBrainGraphFilter(n, filter, searchQuery))
      const query = searchQuery.trim().toLowerCase()
      const match = matches.find((n) => n.label.toLowerCase().startsWith(query)) ?? matches[0]
      if (match) onSelectNode(match.id)
    }
  }

  return (
    <div
      data-testid="company-brain-3d-stage"
      className="@container relative h-[460px] w-full overflow-hidden rounded-2xl border border-border/70 bg-[radial-gradient(circle_at_50%_45%,#131f38_0%,#0b1120_62%,#070b14_100%)] shadow-sm lg:h-full lg:min-h-[520px]"
    >
      {webglFailed ? (
        <InteractiveNodeFallback
          graph={graph}
          selectedNodeId={selectedNodeId}
          onSelectNode={onSelectNode}
          filter={filter}
          searchQuery={searchQuery}
        />
      ) : (
        <>
          <div ref={hostRef} className="size-full cursor-grab active:cursor-grabbing" />
          {/* Non-Overlapping Frosted-Glass HTML Labels */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {labels.map((lbl) => (
              <div
                key={lbl.id}
                style={{ left: `${lbl.x.toFixed(1)}px`, top: `${lbl.y.toFixed(1)}px` }}
                className={cn(
                  "absolute -translate-x-1/2 -translate-y-[145%] rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap text-slate-100 backdrop-blur-md shadow-md",
                  lbl.selected
                    ? "border-white/45 bg-slate-900/95 font-semibold"
                    : "border-white/15 bg-slate-950/80",
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: lbl.colorHex }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[118px] truncate">{lbl.label}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Top HUD Overlay: Spotlight Search + Audience/Type Filter Pills */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/75 px-2.5 py-1.5 text-slate-100 backdrop-blur-md">
          <SearchIcon className="size-3.5 shrink-0 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search 3D brain nodes"
            data-testid="brain-3d-search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search nodes…"
            className="w-36 bg-transparent text-[12px] text-slate-100 placeholder:text-slate-400 outline-none sm:w-44"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear 3D search"
              onClick={() => onSearchChange("")}
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-white"
            >
              <XIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter 3D brain nodes"
          className="pointer-events-auto grid w-full grid-cols-3 items-center gap-1 rounded-lg border border-white/15 bg-slate-950/75 p-1 backdrop-blur-md @min-[400px]:flex @min-[400px]:w-auto"
        >
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                data-testid={`brain-3d-filter-${chip.id}`}
                aria-pressed={active}
                onClick={() => onFilterChange(chip.id)}
                className={cn(
                  "cursor-pointer rounded-md px-0.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors @min-[400px]:px-2",
                  active ? "bg-sky-300 text-slate-950" : "text-slate-300/80 hover:bg-white/10 hover:text-white",
                )}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Bottom HUD Overlay: Compact Legend + Orbit Controls */}
      <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-white/15 bg-slate-950/75 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur-md">
          {LEGEND_ITEMS.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>

        {!webglFailed && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/15 bg-slate-950/75 p-1 backdrop-blur-md">
            <button
              type="button"
              data-testid="brain-3d-orbit-toggle"
              onClick={() => setAutoRotate((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 hover:text-white"
            >
              {autoRotate ? (
                <>
                  <PauseIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <PlayIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Resume
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="brain-3d-reset-view"
              onClick={() => resetViewRef.current?.()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 hover:text-white"
            >
              <RotateCcwIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
              Reset view
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
