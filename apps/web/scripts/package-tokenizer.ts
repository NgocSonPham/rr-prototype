// Build-time only. No provider keys, cookies, model code or remote config.
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, dirname } from "node:path"
import { expectedDigest, revision, tokenizerFiles } from "../src/lib/website-agent/tokenizer-pin"

const origin = "https://huggingface.co"

async function download(path: string) {
  let url = new URL("/deepseek-ai/DeepSeek-V4.1-Flash/resolve/" + revision + "/" + basename(path), origin)
  const signal = AbortSignal.timeout(30000)
  for (let i = 0; i < 4 && url.origin === origin && !url.username && !url.password; i++) {
    const response = await fetch(url, { redirect: "manual", signal })
    if (response.status === 200) return Buffer.from(await response.arrayBuffer())
    await response.body?.cancel()
    const next = response.headers.get("location")
    if (response.status < 300 || response.status >= 400 || !next) break
    url = new URL(next, url)
  }
  throw new Error("Pinned tokenizer download failed")
}

function matches(files: Buffer[]) {
  return createHash("sha256").update(files[0]).update(files[1]).digest("hex") === expectedDigest
}

export async function packageTokenizer() {
  const cached = await Promise.all(tokenizerFiles.map(file => readFile(file))).catch(() => null)
  if (cached && matches(cached)) return
  const files = await Promise.all(tokenizerFiles.map(download))
  if (!matches(files)) throw new Error("Unexpected DeepSeek tokenizer digest")
  await mkdir(dirname(tokenizerFiles[0]), { recursive: true })
  await Promise.all(tokenizerFiles.map((file, i) => writeFile(file, files[i])))
}
