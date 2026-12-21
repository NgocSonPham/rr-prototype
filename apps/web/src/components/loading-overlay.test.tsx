import { LoadingState } from './ui/loading-state'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LoadingHost, OpeningWorkspace } from './loading-overlay'
const rocket = 'data:image/svg+xml;base64,' + readFileSync('public/brand-kit/files/loading-light.svg').toString('base64');
const read = (path: string) => readFileSync(path, 'utf8')
const status = (markup: string) => {
  expect(markup.match(/role="status"/g)).toHaveLength(1)
  expect(markup.match(/id="rrLoading"/g)).toHaveLength(1)
  expect(markup).toMatch(/<[^>]*role="status"[^>]*aria-live="polite"[^>]*>|<[^>]*aria-live="polite"[^>]*role="status"[^>]*>/)
}
const gate = (markup: string, text: string) => {
  const gates = markup.match(/<[^>]*data-rr-wait[^>]*>[\s\S]*?<\/[^>]+>/g) ?? []
  expect(gates).toHaveLength(1)
  expect(gates[0]).toMatch(/\bhidden\b/)
  expect(gates[0]).toContain(text)
}
const loader = (markup: string) => {
  const img = markup.match(/<img[^>]*src="data:image\/svg\+xml;base64,[^"]*"[^>]*>/)?.[0] ?? '';
  expect(markup).toContain(rocket);
  expect(img).toMatch(/(?:width="48"|height="48"|48px|size-12)/)
}
describe('loading overlay', () => {
  it('renders default and custom SSR overlays with hidden wait gates', () => {
    const custom = 'Opening <script>alert(1)</script>'
    const cases = [[renderToStaticMarkup(<><LoadingHost/><OpeningWorkspace/></>), 'data-rr-wait'], [renderToStaticMarkup(<><LoadingHost/><OpeningWorkspace message={custom}/></>), 'Opening &lt;script&gt;alert(1)&lt;/script&gt;']] as const;
    for (const [markup, text] of cases) {
      status(markup); loader(markup); gate(markup, text)
      expect(markup).not.toContain(custom)
    }
    expect(cases[0][0]).toContain('Opening your workspace…')
  })
  it('keeps public/index.html in parity and drops stale loading copy', () => {
    const html = read('public/index.html'), css = read('src/components/loading-overlay.css').trim()
    expect(html).toContain(rocket);
    expect(html).toContain(css); expect(html).toContain('Opening your workspace…'); expect(html.match(/id="rrLoading"/g)).toHaveLength(1)
    for (const file of ['src/components/assistant/state.tsx', 'src/components/project-app.tsx']) { const src = read(file); expect(src).not.toContain('Opening assistant…'); expect(src).not.toContain('Opening project...') }
  })
})

describe('section loading', () => {
  it.each(['page', 'section', 'compact'] as const)('uses the same brand mark and a nonblocking status for %s', size => {
    const html = renderToStaticMarkup(<LoadingState label="Loading assets" size={size} />)
    loader(html)
    expect(html).toContain('class="sr-only">Loading assets')
    expect(html).toContain('data-size="' + size + '"')
    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(html).not.toContain('data-rr-wait')
    expect(html).not.toContain('id="rrLoading"')
  })
})
