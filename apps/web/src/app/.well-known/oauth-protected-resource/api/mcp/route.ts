// RFC 9728 path-aware location for the /api/mcp resource; same document as the root one.
import { protectedResourceMetadata } from "@/lib/mcp/auth/metadata"

export const dynamic = "force-static"
export const GET = protectedResourceMetadata
