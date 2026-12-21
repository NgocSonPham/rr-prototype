import { expect, it, vi } from "vitest"
import { shareReads } from "./share-reads"

const host = "https://example.test"
const url = host + "/rest/v1/campaigns?select=id"
const prepare = () => {
  const send = vi.fn(async () => Response.json([{ id: 1 }]))
  return { read: shareReads(host, send), send }
}

it("gives each reader a separate response and never caches the result", async () => {
  const { read, send } = prepare()
  const values = await Promise.all([read(url).then((r) => r.json()), read(url).then((r) => r.json())])
  expect(values).toEqual([[{ id: 1 }], [{ id: 1 }]])
  expect(send).toHaveBeenCalledTimes(1)
  await read(url)
  expect(send).toHaveBeenCalledTimes(2)
})

it("separates identities, filters, abort signals and writes", async () => {
  const { read, send } = prepare()
  await Promise.all([
    read(url),
    read(url, { headers: { authorization: "Bearer user" } }),
    read(url + "&limit=1"),
    read(url, { signal: new AbortController().signal }),
    read(url, { method: "PATCH" }),
    read(url),
  ])
  expect(send).toHaveBeenCalledTimes(6)
})

it("shares only explicitly read-only RPCs", async () => {
  const { read, send } = prepare()
  const rpc = (name: string) => read(host + "/rest/v1/rpc/" + name, { method: "POST", body: "{}" })
  await Promise.all([
    rpc("list_projects"),
    rpc("list_projects"),
    rpc("create_org_project"),
    rpc("create_org_project"),
  ])
  expect(send).toHaveBeenCalledTimes(3)
})

it("keeps newer reads isolated when an older response settles after a write", async () => {
  const replies: ((r: Response) => void)[] = []
  const read = shareReads(host, (_, init) =>
    init?.method === "PATCH"
      ? Promise.resolve(new Response())
      : new Promise<Response>((resolve) => replies.push(resolve)),
  )
  const load = (user: string) =>
    read(url, { headers: { Authorization: "Bearer " + user } }).then((r) => r.text())
  const before = load("a")
  await read(url, { method: "PATCH" })
  const after = load("a")
  const other = load("b")
  replies[0](new Response("old"))
  expect(await before).toBe("old")
  const repeat = load("a")
  expect(replies).toHaveLength(3)
  replies[1](new Response("new"))
  replies[2](new Response("other"))
  expect(await Promise.all([after, other, repeat])).toEqual(["new", "other", "new"])
})
