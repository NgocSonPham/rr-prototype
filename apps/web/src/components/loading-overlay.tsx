'use client';

import { LoadingMark } from './ui/loading-state';
import { useLayoutEffect, useRef } from 'react';

export const WORKSPACE_NAVIGATE_EVENT = 'rr:workspace-navigate';

/**
 * Client-side navigation inside the authenticated workspace.
 * Pushes URL state and notifies EntryForUser / Dashboard without triggering a full-page reload
 * or the full-screen `#rrLoading` overlay.
 */
export function navigateWorkspaceClient(href: string) {
  if (typeof window === 'undefined') return;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }
  const next = url.pathname + url.search + url.hash;
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (next !== current) {
    window.history.pushState(null, '', next);
  }
  window.dispatchEvent(new CustomEvent(WORKSPACE_NAVIGATE_EVENT, { detail: { href: next } }));
}

export function navigateWorkspace(href: string, project = false) {
  const url = new URL(href, window.location.href), here = window.location; if (url.origin !== here.origin) return;
  if (url.pathname === here.pathname && url.search === here.search && (url.hash || href.trim().endsWith("#"))) return location.assign(href);
  if (document.body.hasAttribute("data-rr-nav")) return;
  const key='rrProjectTarget';let timer=0;
  function cleanup(flag = true) {
    clearTimeout(timer);
    ["keydown", "offline", "pagehide"].forEach((type) => window.removeEventListener(type, onEvent)); document.body.removeAttribute("data-rr-nav");
    if(flag&&project)try{sessionStorage.removeItem(key)}catch{/* storage blocked */}
  }
  function onEvent(event: Event) {
    if (event.type === "keydown") { if ((event as KeyboardEvent).key !== "Escape") return; window.stop(); cleanup(); } else cleanup(event.type !== "pagehide");
  }
  document.body.dataset.rrNav = project ? "Opening your project…" : "Opening your workspace…";
  if(project)try{sessionStorage.setItem(key,JSON.stringify({path:url.pathname,until:Date.now()+15000}))}catch{/* storage blocked */}
  ["keydown", "offline", "pagehide"].forEach((type) => window.addEventListener(type, onEvent)); timer = window.setTimeout(() => cleanup(), 15000);
  try { location.assign(url.href); } catch (error) {
    cleanup();throw error;
  }
}

export function OpeningWorkspace({ message }: { message?: string }) {
  return <i hidden data-rr-wait={message ?? ''} />;
}

export function LoadingHost() {
  const label = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const body = document.body, host = document.getElementById('rrLoading'), page = document.getElementById('rrPage');
    if (!host) return;
    let active = false, previous: HTMLElement | null = null;
    const sync = () => {
      const marker = document.querySelector<HTMLElement>('[data-rr-wait]');
      const nav = body.getAttribute('data-rr-nav');
      const next = marker !== null || nav !== null;
      if (next === active) return;
      active = next;
      if (!active) {
        host.removeAttribute('data-resolved'); page?.removeAttribute('inert'); body.removeAttribute('data-rr-project');
        if (previous?.isConnected) previous.focus({ preventScroll: true });
        previous = null; return;
      }
      if (label.current) label.current.textContent = nav || marker?.dataset.rrWait ||
        (body.hasAttribute('data-rr-project') ? 'Opening your project…' : 'Opening your workspace…');
      host.setAttribute('data-resolved', 'true'); previous = document.activeElement as HTMLElement | null;
      page?.setAttribute('inert', ''); host.focus({ preventScroll: true });
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target, anchor = target instanceof Element ? target.closest<HTMLAnchorElement>('a[data-rr-open]') : null;
      if (!anchor || anchor.origin !== window.location.origin || anchor.hasAttribute('download') || anchor.hash || anchor.target.toLowerCase() === '_blank') return;
      event.preventDefault(); navigateWorkspace(anchor.href, anchor.dataset.rrOpen === 'project');
    };
    const observer = new MutationObserver(sync);
    observer.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-rr-wait', 'data-rr-nav'] });
    document.addEventListener('click', onClick); sync();
    return () => {
      observer.disconnect(); document.removeEventListener('click', onClick);
      host.removeAttribute('data-resolved'); page?.removeAttribute('inert');
      if (active && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div id="rrLoading" role="status" aria-live="polite" tabIndex={-1}>
      <LoadingMark />
      <span ref={label}>Opening your workspace…</span><span className="rr-project-copy">Opening your project…</span>
    </div>
  );
}
