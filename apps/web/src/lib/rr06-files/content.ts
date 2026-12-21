import { getSharp } from "next/dist/server/image-optimizer/sharp"
import { createHash } from "node:crypto"
import { FileError, type FileRef } from "./types"

export async function inspect(file: File, output: boolean) {
  const name = file.name
  if (
    !name.trim() ||
    name.length > 180 ||
    name === "." ||
    name === ".." ||
    /[\\/]/.test(name) ||
    /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(name)
  ) {
    throw new FileError(400, "Invalid file name")
  }
  const mimes = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    pdf: "application/pdf",
    txt: "text/plain",
    md: "text/markdown",
    csv: "text/csv",
    html: "text/html",
  } as const
  if (name.lastIndexOf(".") <= 0) throw new FileError(415, "Missing file extension")
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase()
  const mime = Object.prototype.hasOwnProperty.call(mimes, ext) ? mimes[ext as keyof typeof mimes] : undefined
  const allowedOutput = new Set(["image/png", "image/jpeg", "image/webp", "text/markdown", "text/html"])
  if (!mime || (output ? !allowedOutput.has(mime) : mime === "text/html")) {
    throw new FileError(415, "Unsupported file type")
  }
  const declared = (file.type ?? "").split(";")[0].trim().toLowerCase()
  const mimeOk =
    !declared ||
    declared === "application/octet-stream" ||
    declared === mime ||
    ((mime === "text/markdown" || mime === "text/csv") && declared === "text/plain") ||
    (mime === "text/csv" && declared === "application/vnd.ms-excel")
  if (!mimeOk) throw new FileError(415, "Unsupported file type")
  if (file.size === 0) throw new FileError(400, "File is empty")
  if (file.size > 10 * 1024 * 1024) throw new FileError(413, "File too large")
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (mime.startsWith("image/")) await imageInfo(bytes, mime)
  else if (mime === "application/pdf") await pdfText(bytes, false)
  else decodeText(bytes)
  return { name, mime, bytes, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }
}
export async function imageInfo(bytes: Uint8Array, mime: string): Promise<string> {
  try {
    const png =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    const riff = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
    const webp = riff && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
    if (!png && !jpeg && !webp) throw new FileError(415, "Invalid image.")
    const expected =
      mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpeg" : mime === "image/webp" ? "webp" : ""
    const image = getSharp(undefined, undefined)(bytes, { limitInputPixels: 24000000, failOn: "error" })
    const meta = await image.metadata()
    if (meta.format !== expected || (meta.pages ?? 1) > 1 || !meta.width || !meta.height)
      throw new FileError(415, "Invalid image.")
    await image.stats()
    return `Image (${meta.width} x ${meta.height}). Metadata only. Image pixels unavailable to this text model.`
  } catch {
    throw new FileError(415, "Invalid image.")
  }
}

export async function pdfText(bytes: Uint8Array, extract: boolean): Promise<string> {
  const decoder = new TextDecoder("latin1")
  const tail = decoder.decode(bytes.subarray(Math.max(0, bytes.length - 1024)))
  let destroy: (() => Promise<void>) | undefined
  try {
    if (decoder.decode(bytes.subarray(0, 5)) !== "%PDF-" || !tail.includes("%%EOF"))
      throw new FileError(422, "Invalid PDF file")
    const { getDocumentProxy, extractText } = await import("unpdf")
    const pdf = await getDocumentProxy(new Uint8Array(bytes))
    destroy = () => pdf.loadingTask.destroy()
    if (pdf.numPages > 150) throw new FileError(422, "PDF has more than 150 pages")
    if (!extract) return ""
    const result = await extractText(pdf, { mergePages: true })
    const raw = Array.isArray(result.text) ? result.text.join("\n") : result.text
    const content = raw.trim()
    if (!content) throw new FileError(422, "PDF contains no extractable text")
    return content.slice(0, 4000)
  } catch (error) {
    if (error instanceof FileError) throw error
    throw new FileError(422, "PDF could not be extracted")
  } finally {
    await destroy?.().catch(() => undefined)
  }
}
function decodeText(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    throw new FileError(422, "File is not valid UTF-8 text")
  }
  if (!text.trim() || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/.test(text)) {
    throw new FileError(422, "File is not valid text")
  }
  return text
}

export async function excerpt(bytes: Uint8Array, mime: string, ref: FileRef): Promise<string> {
  const type = mime.split(";")[0].trim().toLowerCase()
  if (type.startsWith("image/")) {
    if (ref.quote) throw new FileError(422, "Quotes are not supported for images")
    return imageInfo(bytes, mime)
  }
  if (ref.pin) throw new FileError(422, "Pins are only supported for images")
  if (type === "application/pdf") {
    if (ref.quote) throw new FileError(422, "Quotes are not supported for PDF files")
    return pdfText(bytes, true)
  }
  const text = decodeText(bytes)
  if (!ref.quote) return text.slice(0, 4000)
  const { start, end, text: quoted } = ref.quote
  if (start < 0 || end <= start || end > text.length) throw new FileError(422, "Invalid quote")
  if (text.slice(start, end) !== quoted) throw new FileError(422, "Quote does not match the file text")
  return quoted
}
