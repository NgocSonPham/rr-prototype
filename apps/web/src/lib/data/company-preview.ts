import { useEffect, useState } from "react"
import type { Company } from "../entry-path"
import { assetRequest } from "./assets"
import { getClient } from "./client"

type Identity = { name?: string; tagline?: string; logoUrl?: string }

export function useCompanyPreview(org?: Company) {
  const id = org?.id
  const [saved, setSaved] = useState<{ id: string; identity: Identity }>()
  useEffect(() => {
    const client = getClient()
    if (!client || !id) return
    let live = true
    async function load() {
      const user = (await client?.auth.getSession())?.data.session?.user.id
      if (!user || !live || !id) return
      const identity = await assetRequest<Identity>(
        { user, company: id, library: "company", project: null }, "previewIdentity"
      )
      if (live) setSaved({ id, identity })
    }
    const refresh = () => void load().catch(() => {
      if (live) setSaved(undefined)
    })
    refresh()
    const timer = setInterval(refresh, 240000)
    return () => { live = false; clearInterval(timer) }
  }, [id])
  const brand = saved?.id === id ? saved?.identity : undefined
  const demo = process.env.NEXT_PUBLIC_BOOK2_REHEARSAL && org?.slug === "workoptional-ai"
  return {
    name: brand?.name || org?.name,
    tagline: brand?.tagline || (demo ? "Automate Work, Amplify Life" : undefined),
    logoUrl: brand?.logoUrl || org?.logoUrl || (demo ? "/demo/book2/workoptional.png" : undefined),
  }
}
