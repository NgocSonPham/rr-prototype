import { describe, expect, it } from "vitest"
import { DRIVE_TOKEN_REFRESH_AFTER_S, pickerToken, type DriveTokenRow } from "./drive"
import { ConnectError, refreshGoogleAccessToken, type FetchLike } from "./oauth"
import { driveFileId, driveFileRows, driveFileUrl, pickedDocs, pickerConfig } from "./picker"
import { driveFileIdOf, isCampaignFile } from "../data/campaigns-files"
import { FILE_GROUP_LABEL, fileGroup } from "../data/files-view"

const NOW = Date.parse("2026-12-10T10:00:00Z")
const row = (ageS: number, refresh: string | null = "refresh-secret"): DriveTokenRow => ({
  connection_id: "g1",
  access_token: "stored-access",
  refresh_token: refresh,
  token_updated_at: new Date(NOW - ageS * 1000).toISOString(),
})

describe("pickerToken (Google Picker token route)", () => {
  it("hands out the stored token while it is young, with the seconds it has left", async () => {
    let refreshed = false
    const result = await pickerToken({ row: row(600), refresh: async () => ((refreshed = true), { accessToken: "x", refreshToken: null, expiresIn: 3599 }), store: async () => {}, now: NOW })
    expect(result).toEqual({ accessToken: "stored-access", expiresIn: 3000, refreshed: false })
    expect(refreshed).toBe(false)
  })

  it("refreshes an old token and stores the new one", async () => {
    const stored: unknown[][] = []
    const result = await pickerToken({
      row: row(DRIVE_TOKEN_REFRESH_AFTER_S + 1),
      refresh: async (rt) => {
        expect(rt).toBe("refresh-secret")
        return { accessToken: "new-access", refreshToken: null, expiresIn: 3599 }
      },
      store: async (...a) => void stored.push(a),
      now: NOW,
    })
    expect(result).toEqual({ accessToken: "new-access", expiresIn: 3599, refreshed: true })
    expect(stored).toEqual([["new-access", null]])
  })

  it("asks for a reconnect when the token is dead and there is no refresh token", async () => {
    await expect(pickerToken({ row: row(4000, null), refresh: async () => ({ accessToken: "", refreshToken: null, expiresIn: null }), store: async () => {}, now: NOW })).rejects.toMatchObject({ code: "needs_reconnect" })
  })
})

describe("refreshGoogleAccessToken", () => {
  const app = { clientId: "id", clientSecret: "client-secret", source: "env" as const }

  it("posts a refresh_token grant and reads the new token", async () => {
    let body = ""
    const f: FetchLike = async (url, init) => {
      expect(url).toBe("https://oauth2.googleapis.com/token")
      body = String(init?.body)
      return Response.json({ access_token: "a2", expires_in: 3599, scope: "openid https://www.googleapis.com/auth/drive.file" })
    }
    const tokens = await refreshGoogleAccessToken("rt", app, f)
    expect(tokens.accessToken).toBe("a2")
    expect(new URLSearchParams(body).get("grant_type")).toBe("refresh_token")
  })

  it("turns invalid_grant into needs_reconnect without secrets in the message", async () => {
    const error = await refreshGoogleAccessToken("rt-secret", app, async () => Response.json({ error: "invalid_grant" }, { status: 400 })).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ConnectError)
    expect((error as ConnectError).code).toBe("needs_reconnect")
    expect((error as Error).message).not.toMatch(/rt-secret|client-secret/)
  })
})

describe("Picker helpers", () => {
  const data = {
    action: "picked",
    docs: [
      { id: "1AbCdEfGhIjKlMnOp", name: "Launch brief", mimeType: "application/vnd.google-apps.document", url: "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", sizeBytes: "1200" },
      { id: "bad", name: "short id" },
      { id: "2ZyXwVuTsRqPoNm", name: "", mimeType: "text/plain" },
    ],
  }

  it("keeps picked docs with a real id and name", () => {
    expect(pickedDocs(data)).toEqual([
      { id: "1AbCdEfGhIjKlMnOp", name: "Launch brief", mimeType: "application/vnd.google-apps.document", url: "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", sizeBytes: 1200 },
    ])
    expect(pickedDocs(null)).toEqual([])
  })

  it("records them as gdrive files rows, once per campaign", () => {
    const docs = pickedDocs(data)
    expect(driveFileRows(docs, "ws", "camp")).toEqual([
      { workspace_id: "ws", campaign_id: "camp", name: "Launch brief", path: "gdrive:1AbCdEfGhIjKlMnOp", mime_type: "application/vnd.google-apps.document", size: 1200, kind: "gdrive", created_by: "you" },
    ])
    expect(driveFileRows([...docs, ...docs], "ws", null)).toHaveLength(1)
    expect(driveFileRows(docs, "ws", "camp", new Set(["gdrive:1AbCdEfGhIjKlMnOp"]))).toEqual([])
  })

  it("parses paths, builds the Drive link and reads the Picker settings", () => {
    expect(driveFileId("gdrive:1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp")
    expect(driveFileIdOf("ws/camp/1-brief.md")).toBeNull()
    expect(driveFileUrl("1AbCdEfGhIjKlMnOp")).toBe("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp")
    expect(pickerConfig({ key: "", app: "1" })).toBeNull()
    expect(pickerConfig({ key: "k", app: "" })).toEqual({ apiKey: "k", appId: null })
  })

  it("shows project-wide Drive files in every campaign of that project, under their own group", () => {
    expect(isCampaignFile({ campaign_id: null, workspace_id: "ws", kind: "gdrive" }, "camp", "ws")).toBe(true)
    expect(isCampaignFile({ campaign_id: null, workspace_id: "other", kind: "gdrive" }, "camp", "ws")).toBe(false)
    expect(isCampaignFile({ campaign_id: null, workspace_id: "ws", kind: "doc" }, "camp", "ws")).toBe(false)
    expect(isCampaignFile({ campaign_id: "camp", workspace_id: "ws", kind: "doc" }, "camp", null)).toBe(true)
    expect(fileGroup({ kind: "gdrive", mimeType: "image/png", createdBy: "you" })).toBe("drive")
    expect(FILE_GROUP_LABEL.drive).toBe("From Google Drive")
  })
})
