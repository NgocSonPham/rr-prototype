import { getClient, IS_MOCK } from "./client"
import { demoAssetRequest } from "../mock/demo-assets"
import type { Scope } from "../assets"

export async function assetRequest<T>(
  scope: Scope,
  action: string,
  fields: Record<string, unknown> = {},
  onProgress?: (n: number) => void,
): Promise<T> {
  if (IS_MOCK) return demoAssetRequest<T>(scope, action, fields, onProgress)
  const session = (await getClient()?.auth.getSession())?.data.session
  if (!session || session.user.id !== scope.user) throw Error("Sign in again to access this library.")
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/assets")
    xhr.setRequestHeader("Authorization", "Bearer " + session.access_token)
    xhr.timeout = 120000
    xhr.responseType = "json"
    xhr.onerror = xhr.ontimeout = () =>
      reject(Error("Storage is unreachable. Check your connection and retry."))
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response) resolve(xhr.response)
      else reject(Error(xhr.response?.error || "Storage is unavailable. Please retry."))
    }
    const body: Record<string, unknown> = { ...fields, ...scope, action }
    if (fields.file instanceof File) {
      const form = new FormData()
      for (const [key, value] of Object.entries(body)) {
        form.append(key, value instanceof File ? value : String(value ?? ""))
      }
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress?.(Math.round((e.loaded * 100) / e.total))
      }
      xhr.send(form)
    } else {
      xhr.setRequestHeader("Content-Type", "application/json")
      xhr.send(JSON.stringify(body))
    }
  })
}
