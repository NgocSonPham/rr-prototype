const MAX_WIDGET_PAGE_PATH = 240

/** @param {unknown} value A root-relative path or a legacy HTTP(S) page URL. */
export function normalizeWidgetPagePath(value) {
  if (typeof value !== 'string') return undefined

  const context = value.split(/[?#]/, 1)[0]
  const relative = context.startsWith('/') && !context.startsWith('//')
  if (!relative && !/^https?:\/\/[^/]/i.test(context)) return undefined
  if (/[\s\\\p{Cc}\p{Cf}]/u.test(context)) return undefined

  try {
    const { pathname } = new URL(context, 'https://widget.invalid')
    // Keep the URL's encoded path. Reject ambiguous separators and invisible characters.
    if (pathname.length > MAX_WIDGET_PAGE_PATH || pathname.startsWith('//') ||
        /%(?:23|2f|3f|5c)/i.test(pathname) || /[\p{Cc}\p{Cf}]/u.test(decodeURIComponent(pathname))) {
      return undefined
    }
    return pathname
  } catch {
    return undefined
  }
}
