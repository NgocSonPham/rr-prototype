import { getClient, IS_MOCK } from "./client"
import { visibleInRehearsal } from "./rehearsal-projects"
import type { Company } from "../entry-path"

const demo: Company = {
  id: "demo",
  name: "WorkOptional.ai",
  slug: "workoptional-ai",
  canCreate: true,
  logoUrl: "/demo/workoptional/logo-wave.png",
  color: "#E11D48",
  projects: [
    {
      id: "workoptional-book-2",
      name: "The Ten Commandments for the AI Age",
      slug: "the-ten-commandments-for-the-ai-age",
      role: "owner",
      active: true,
    },
  ],
}

const demoBook2Meta: Record<string, unknown> = {
  brief_revision: 3,
  brief: {
    description:
      "Launch sprint for The Ten Commandments for the AI Age — Ten Myths to Drop, Ten Rules to Keep by San Eng, Dr. Felix Arndt, and Alvin Foo. Ebook releases 23 February 2027 with net proceeds donated to charity.",
    goal: "Earn 100 confirmed opt-in launch-update signups in 14 days at workoptional.ai/book through organic LinkedIn, Facebook, and website channels.",
    audience:
      "Knowledge workers, founders, executives, and mid-career professionals seeking practical AI frameworks and durable time freedom (education, not investment advice).",
    channels: "LinkedIn · Facebook · Website Assistant (Coco) · Email Newsletter",
    notes:
      "Day-3 checkpoint: if confirmed signups are 10 or below, revise the opening myth hook. Keep every external claim grounded in approved manuscript excerpts.",
  },
}
let pending: { user: string; promise: Promise<Company[]> } | undefined

export function directory(user: string): Promise<Company[]> {
  if (IS_MOCK) return Promise.resolve([demo])
  if (pending?.user === user) return pending.promise
  const promise = Promise.resolve(getClient()!.rpc("entry_directory" as never))
    .then(({ data, error }) => {
      if (error || !Array.isArray(data)) throw Error("We couldn’t load your companies. Please try again.")
      return (data as Company[]).map(org => ({
        ...org,
        projects: org.projects.filter(project => visibleInRehearsal(project.id)),
      }))
    })
    .finally(() => {
      if (pending?.promise === promise) pending = undefined
    })
  pending = { user, promise }
  return promise
}

export class CompanyNameConflict extends Error {}

export async function createCompany(name: string, slug: string) {
  if (IS_MOCK) return slug || "demo"
  const { data, error } = await getClient()!.rpc(
    "create_organization" as never,
    { org_name: name, org_slug: slug } as never,
  )
  if (error?.code === "23505") throw new CompanyNameConflict()
  if (error) throw Error("We couldn’t create your company. Please try again.")
  if (typeof data !== "string") throw Error("Could not confirm company creation.")
  return data
}

export async function activate(id: string) {
  if (IS_MOCK) {
    if (typeof window !== "undefined") window.localStorage.setItem("rr:project-switch", id)
    return
  }
  const { error } = await getClient()!.rpc("set_active_project" as never, { ws: id } as never)
  if (error) throw Error("This project could not be opened. Check your access and retry.")
  window.localStorage.setItem("rr:project-switch", id)
}

export async function entryMeta(ws: string): Promise<Record<string, unknown> | null> {
  if (IS_MOCK) return demoBook2Meta
  const { data } = await getClient()!.from("workspaces").select("meta").eq("id", ws).single()
  const row: unknown = data
  if (!row || typeof row !== "object" || !("meta" in row)) return null
  const meta = row.meta
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : null
}
