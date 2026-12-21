import { describe, expect, it } from "vitest"
import { resolveActiveWorkspace, type Caller } from "./server"

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"

function caller(projects: { id: string; active: boolean }[]): Caller {
  return {
    user: { id: "user" } as Caller["user"],
    client: { rpc: async () => ({ data: projects, error: null }) } as unknown as Caller["client"],
    name: "QA",
  }
}

describe("resolveActiveWorkspace", () => {
  it("writes only to the signed active project", async () => {
    const c = caller([{ id: A, active: false }, { id: B, active: true }])
    await expect(resolveActiveWorkspace(c, A)).rejects.toMatchObject({ code: "not_active_workspace" })
    await expect(resolveActiveWorkspace(c, B)).resolves.toBe(B)
    await expect(resolveActiveWorkspace(c, null)).resolves.toBe(B)
  })

  it("refuses when the caller has no project", async () => {
    await expect(resolveActiveWorkspace(caller([]), null)).rejects.toMatchObject({ code: "not_member" })
  })
})