// POST /api/connect/drive-token: a short-lived Google access token (drive.file)
// for the Google Picker, for the signed-in member's workspace connection only.
// Logic: src/lib/connect/drive.ts.
import { driveToken } from "@/lib/connect/drive"

export const runtime = "nodejs"

export function POST(request: Request): Promise<Response> {
  return driveToken(request)
}
