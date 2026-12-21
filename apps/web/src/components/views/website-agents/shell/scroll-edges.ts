/** Which ends of a horizontal row hide more items (a 2px slack absorbs sub-pixel widths). */
export function scrollEdges(scrollLeft: number, scrollWidth: number, clientWidth: number) {
  return { start: scrollLeft > 2, end: scrollLeft + clientWidth < scrollWidth - 2 }
}

/**
 * The scroll position that shows an item whole, clear of the edge fades
 * (`inset` px at each end), moving as little as possible. `null` when the item
 * is already in view. Offsets are relative to the start of the row's content.
 */
export function scrollToShow(item: { start: number; end: number }, row: { scrollLeft: number; clientWidth: number; scrollWidth: number }, inset: number) {
  const max = Math.max(0, row.scrollWidth - row.clientWidth)
  const viewStart = row.scrollLeft + (row.scrollLeft > 0 ? inset : 0)
  const viewEnd = row.scrollLeft + row.clientWidth - (row.scrollLeft < max ? inset : 0)
  let next: number | null = null
  if (item.start < viewStart) next = item.start - inset
  else if (item.end > viewEnd) next = item.end - row.clientWidth + inset
  if (next === null) return null
  const clamped = Math.min(max, Math.max(0, Math.round(next)))
  return clamped === row.scrollLeft ? null : clamped
}

/** One click on an edge arrow: most of a row's width, keeping a little overlap. */
export function pageStep(clientWidth: number) {
  return Math.max(80, Math.round(clientWidth * 0.7))
}
