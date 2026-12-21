import type { SourceAsset } from "./website"
const MAX_CHARS = 3450000
const MAX_PER_GROUP = 3
export function selectAssets(sources: { assets?: SourceAsset[]; assetFailures?: number }[]) {
  const failures = sources.reduce((sum, source) => sum + (source.assetFailures ?? 0), 0)
  const all: SourceAsset[] = []
  let firstLogo: SourceAsset | undefined, firstImage: SourceAsset | undefined
  for (const source of sources)
    for (const asset of source.assets ?? []) {
      all.push(asset)
      if (asset.kind === "logos" && !firstLogo) firstLogo = asset
      if (asset.kind === "images" && !firstImage) firstImage = asset
    }
  const ordered = [
    ...all.filter((asset) => asset === firstLogo || asset === firstImage),
    ...all.filter((asset) => asset.kind === "logos" && asset !== firstLogo),
    ...all.filter((asset) => asset.kind === "images" && asset !== firstImage),
  ]
  const logos: SourceAsset[] = [],
    images: SourceAsset[] = []
  const seenUrls = new Set<string>(),
    seenData = new Set<string>()
  let used = 0,
    dropped = 0
  for (const asset of ordered) {
    if (seenUrls.has(asset.url) || seenData.has(asset.data)) continue
    seenUrls.add(asset.url)
    seenData.add(asset.data)
    const group = asset.kind === "logos" ? logos : images
    if (group.length >= MAX_PER_GROUP) continue
    if (used + asset.data.length > MAX_CHARS) {
      dropped++
      continue
    }
    used += asset.data.length
    group.push(asset)
  }
  return { assets: [...logos, ...images], assetFailures: failures + dropped }
}
