// POST /api/connect/status: which platforms can connect (app keys + encryption
// key present) and which own keys the workspace saved. Never returns a value.
import { connectStatus } from "@/lib/connect/handlers"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return connectStatus(request)
}
