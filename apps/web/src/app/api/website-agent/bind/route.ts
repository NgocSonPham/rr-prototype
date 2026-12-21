// Deliberate Website binding from Websites › General.
import { handleBindWebsite } from "@/lib/website-agent/bind/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleBindWebsite(request)
}