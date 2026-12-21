// The Versions and Sync screens use a signed-in POST for reads and for
// confirmed mutations. The production Next.js server handles the request.
import { handleVersions } from "@/lib/website-agent/versions/http"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return handleVersions(request)
}
