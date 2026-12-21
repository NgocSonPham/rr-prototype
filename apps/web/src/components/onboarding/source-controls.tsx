"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { FileText, RefreshCw, Upload, X } from "lucide-react";
import type { Project } from "./brand/adapter";
import { AssetImage } from "./brand/visual";
import { Agent } from "./brand/artwork";

const MAX_FILES = 5;
const MAX_TOTAL_BYTES = 4_000_000;

const TEAM = [
  { id: "scout", title: "Scout" },
  { id: "coco", title: "Coco" },
  { id: "ollie", title: "Ollie" },
  { id: "inky", title: "Inky" },
  { id: "bea", title: "Bea" },
] as const;

function validatePdf(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return `${file.name} is not a PDF.`;
  }
  if (file.size === 0) {
    return `${file.name} is empty.`;
  }
  return null;
}

function validateTotal(files: File[]): string | null {
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) {
    return "PDFs must total no more than 4 MB combined.";
  }
  return null;
}

function validateIncoming(
  incoming: File[],
  currentFiles: File[],
): string | null {
  const problems: string[] = [];

  if (currentFiles.length + incoming.length > MAX_FILES) {
    problems.push(`You can add up to ${MAX_FILES} PDFs in total.`);
  }

  for (const file of incoming) {
    const problem = validatePdf(file);
    if (problem) problems.push(problem);
  }

  const totalProblem = validateTotal([...currentFiles, ...incoming]);
  if (totalProblem) problems.push(totalProblem);

  return problems.length > 0 ? problems.join(" ") : null;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

function FileItem({
  file,
  onReplace,
  onRemove,
}: {
  file: File;
  onReplace: (next: File) => void;
  onRemove: () => void;
}) {
  const replaceInputRef = useRef<HTMLInputElement>(null);

  return (
    <li className="pdf-item">
      <span className="pdf-item-icon">
        <FileText aria-hidden="true" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="pdf-item-name" title={file.name}>
          {file.name}
        </span>
        <span className="pdf-item-size">{formatBytes(file.size)}</span>
      </span>

      <button
        type="button"
        onClick={() => replaceInputRef.current?.click()}
        aria-label={`Replace ${file.name}`}
        title={`Replace ${file.name}`}
        className="pdf-replace"
      >
        <RefreshCw aria-hidden="true" />
        <span className="hidden sm:inline">Replace</span>
      </button>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        title={`Remove ${file.name}`}
        className="pdf-remove"
      >
        <X aria-hidden="true" />
      </button>

      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = "";
          if (next) onReplace(next);
        }}
      />
    </li>
  );
}

export function PdfSources({
  files,
  onChange,
  onError,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  onError: (message: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const [isDragging, setIsDragging] = useState(false);

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;

    const problem = validateIncoming(incoming, files);
    if (problem) {
      onError(problem);
      return;
    }

    onChange([...files, ...incoming]);
    onError("");
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files;
    if (picked && picked.length > 0) addFiles(picked);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
  }

  function replaceAt(index: number, nextFile: File) {
    const next = files.map((file, itemIndex) =>
      itemIndex === index ? nextFile : file,
    );
    const problem = validatePdf(nextFile) ?? validateTotal(next);
    if (problem) {
      onError(problem);
      return;
    }

    onChange(next);
    onError("");
  }

  function removeAt(index: number) {
    onChange(files.filter((_, itemIndex) => itemIndex !== index));
    onError("");
  }

  return (
    <div className="pdf-sources">
      <div className="pdf-head">
        <h2>Brand guides or brochures (PDF)</h2>
        <span>
          {files.length}/{MAX_FILES}
        </span>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handlePick}
      />

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => {
          const related = event.relatedTarget;
          if (!(related instanceof Node) || !event.currentTarget.contains(related)) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
        aria-label="Add Brand guides or brochures (PDF)"
        aria-describedby={helpId}
        className={`pdf-drop${isDragging ? " dragging" : ""}`}
      >
        <span className="pdf-drop-icon">
          <Upload aria-hidden="true" />
        </span>
        <span className="pdf-drop-text">
          {isDragging ? "Drop PDFs to add" : "Drop PDFs here or browse"}
        </span>
        <small id={helpId}>Max 5 files · up to 4 MB combined</small>
      </button>

      {files.length > 0 ? (
        <ul className="pdf-list" aria-label="Selected Brand guides or brochures (PDF)">
          {files.map((file, index) => (
            <FileItem
              key={`${file.name}-${file.lastModified}-${file.size}-${index}`}
              file={file}
              onReplace={(next) => replaceAt(index, next)}
              onRemove={() => removeAt(index)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function PendingAnalysis({
  progress,
  brand,
  name,
  urls,
  imageNames = [],
  action,
  files,
  onComplete,
  onReveal,
}: {
  progress?: string;
  brand?: Project;
  onReveal?: () => void;
  onComplete?: () => void;
  name: string;
  urls: string[];
  imageNames?: string[];
  action?: React.ReactNode;
  files: File[];
}) {
  const section = useRef<HTMLElement>(null);
  const mountTime = useRef(0);
  const completed = useRef(false);
  useLayoutEffect(() => {
    const root = section.current;
    mountTime.current = performance.now();
    if (!root) return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      root.dataset.motion =
        process.env.NEXT_PUBLIC_RR_ANALYSIS_MOTION === "full" || !mq.matches ? "full" : "reduce";
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  useLayoutEffect(() => {
    const root = section.current;
    if (!root || !onComplete) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const art = root.querySelector<HTMLElement>(".constellation")!;
    const complete = () => {
      if (completed.current) return;
      completed.current = true;
      onComplete();
    };
    if (
      (motion.matches && process.env.NEXT_PUBLIC_RR_ANALYSIS_MOTION !== "full") ||
      document.hidden ||
      !art?.animate
    ) {
      complete();
      return;
    }
    const lead = Math.max(0, 1380 - (performance.now() - mountTime.current));
    const prior = root.style.cssText;
    const rect = art.getBoundingClientRect();
    const top = Math.max(0, root.parentElement!.querySelector(".steps")!.getBoundingClientRect().bottom);
    const x = document.documentElement.clientWidth / 2 - rect.left - rect.width / 2;
    const y = (top + innerHeight) / 2 - rect.top - rect.height / 2;
    const scale = Math.min(1, (innerHeight - top) / rect.height);
    const animations: Animation[] = [];
    function play(el: Element, frames: Keyframe[], duration: number, delay = 0) {
      const animation = el.animate(frames, {
        duration,
        delay,
        fill: "forwards",
        easing: "cubic-bezier(.42,0,.22,1)",
      });
      animations.push(animation);
      return animation;
    }
    const bounds = root.getBoundingClientRect();
    Object.assign(root.style, {
      position: "fixed",
      top: bounds.top + "px",
      left: bounds.left + "px",
      width: bounds.width + "px",
      height: bounds.height + "px",
      pointerEvents: "none",
      zIndex: "2",
    });
    const copy = root.querySelector(".analysis-copy");
    if (copy) play(copy, [{ opacity: 1 }, { opacity: 0 }], 380, lead);
    play(art, [{ transform: "none" }, { transform: `translate(${x}px, ${y}px) scale(${scale})` }], 680, lead);
    const network = art.querySelector(".network");
    if (network) {
      play(
        network,
        [{ transform: "rotate(0deg) scale(1)" }, { transform: "rotate(48deg) scale(0.1)" }],
        740,
        lead + 350,
      );
      play(network, [{ opacity: 1 }, { opacity: 0 }], 400, lead + 690);
    }
    art
      .querySelectorAll(".planet")
      .forEach((el) => play(el, [{ rotate: "0deg" }, { rotate: "-48deg" }], 740, lead + 350));
    let disposed = false, revealed = false;
    const reveal = () => {
      if (disposed || completed.current || revealed) return;
      revealed = true;
      onReveal?.();
    };
    const fallbackTimer = window.setTimeout(() => {
      if (disposed || completed.current) return;
      reveal();
      complete();
    }, lead + 2200);
    void (async () => {
      try {
        await Promise.all(animations.map((a) => a.finished));
        if (disposed || completed.current) return;
        const fade = play(art, [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.32 }, { opacity: 0, offset: 1 }], 570);
        fade.effect?.updateTiming({ easing: "linear" });
        await play(art, [{}, {}], 180).finished;
        if (disposed || completed.current) return;
        reveal();
        await fade.finished;
        if (disposed || completed.current) return;
        complete();
      } catch { /* intentional: cleanup cancels WAAPI, fallback handles unexpected rejection */ }
    })();
    const onVisibility = () => {
      if (document.hidden) complete();
    };
    const onMotion = () => {
      if (motion.matches) complete();
    };
    const full = process.env.NEXT_PUBLIC_RR_ANALYSIS_MOTION === "full";
    document.addEventListener("visibilitychange", onVisibility);
    if (!full) motion.addEventListener("change", onMotion);
    return () => {
      disposed = true;
      window.clearTimeout(fallbackTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      if (!full) motion.removeEventListener("change", onMotion);
      animations.forEach((animation) => animation.cancel());
      root.style.cssText = prior;
    };
  }, [onComplete, onReveal]);
  const headingId = useId();
  const label = name.trim() || "Your brand";
  const initial = Array.from(label)[0]?.toUpperCase();
  const logo = brand?.gallery?.logos[0];
  const people = TEAM.map(({ id, title }, i) => {
    const angle = (i * 2 * Math.PI) / TEAM.length - Math.PI / 2;
    return {
      id,
      title,
      phase: { "--phase": `${(i - TEAM.length) * 460}ms` } as React.CSSProperties,
      x: 50 + 38 * Math.cos(angle),
      y: 50 + 38 * Math.sin(angle),
    };
  });

  return (
    <section
      ref={section}
      className="analysis pending"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-labelledby={headingId}
    >
      <div className="analysis-copy">
        <span className="intake-kicker">Your brand</span>
        <h1 id={headingId}>Your team at work.</h1>
        <div aria-live="polite" aria-atomic="true" className="task-line">
          <div className="flex items-start gap-3">
            <Agent name={progress ? "ollie" : "inky"} size={42} />
            <div className="min-w-0 flex-1">
              <strong>{progress || "Preparing your Brand Kit"}</strong>
              <p>{!urls.length && !files.length && imageNames.length ? "Finding colors in your images." : "Looking for your visual style and tone of voice."}</p>
            </div>
          </div>
        </div>
        <div className="meter indeterminate" aria-hidden="true">
          <span />
        </div>
        <ul className="inputs" aria-label="Sources pending analysis">
          {urls.map((url, index) => (
            <li key={`url-${index}-${url}`} className="flex justify-between gap-2">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="truncate"
                title={url}
              >
                {url}
              </a>
            </li>
          ))}
          {files.map((file, index) => (
            <li key={`file-${index}-${file.name}`} className="flex justify-between gap-2">
              <span className="truncate" title={file.name}>
                {file.name}
              </span>
            </li>
          ))}
          {imageNames.map((name, index) => <li key={index} className="truncate">{name}</li>)}
          {urls.length === 0 && files.length === 0 && !imageNames.length ? (
            <li>No sources were provided.</li>
          ) : null}
        </ul>
        {action && <div className="analysis-action">{action}</div>}
      </div>

      <div className="constellation" aria-hidden="true">
        <div className="constellation-grid" />
        <div className="wheel">
          <div className="network">
            <svg
              viewBox="0 0 100 100"
              className="absolute inset-0 size-full overflow-visible"
            >
              {[19, 29, 38, 47, 56].map((r) => (
                <circle
                  key={r}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke="#ffffff"
                  opacity={r === 38 ? 0.47 : 0.17}
                  strokeWidth=".22"
                />
              ))}
              {people.map(({ id, phase, x, y }) => (
                <g key={id} style={phase}>
                  <line
                    x1={x}
                    y1={y}
                    x2="50"
                    y2="50"
                    stroke="#fff"
                    opacity=".3"
                    strokeWidth=".32"
                  />
                  <line
                    className="energy"
                    x1={x}
                    y1={y}
                    x2="50"
                    y2="50"
                    pathLength="100"
                    stroke="#fff"
                    strokeWidth=".83"
                    strokeLinecap="round"
                  />
                </g>
              ))}
            </svg>
            {people.map(({ id, title, phase, x, y }) => (
              <div
                key={id}
                className="planet"
                style={{ ...phase, left: x + "%", top: y + "%" }}
              >
                <Agent name={id} size={80} />
                <span>{title}</span>
              </div>
            ))}
          </div>
          <div className="hub">
            {brand && logo ? (
              <AssetImage key={logo.id} project={brand} file={logo} contain fallback={initial} />
            ) : initial}
          </div>
        </div>
        <div className="brand-caption">{label}</div>
      </div>
    </section>
  );
}
