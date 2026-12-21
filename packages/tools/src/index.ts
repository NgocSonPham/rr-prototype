// Built-in agent tools: plain async functions with a JSON schema each. The
// tool runtime (#31) only has to register them; the orchestrator (#30) acts on
// the hand-off `crew.mention` returns.

export { ToolError, requireString } from "./errors.ts"
export { htmlToText, decodeEntities } from "./html.ts"
export type {
  ApprovalRequestInput,
  ApprovalsTable,
  BrainAdapter,
  FileRecord,
  FilesTable,
  InboxItemInput,
  InboxTable,
  JsonSchema,
  StorageAdapter,
  Tool,
  ToolContext,
  ToolEffect,
} from "./types.ts"

export { createMemoryFilesTable, createMemoryStorage } from "./adapters/memory.ts"
export type { MemoryFilesTable, MemoryStorage } from "./adapters/memory.ts"

export { createPostgresFilesTable } from "./adapters/postgres-files.ts"
export type { SqlQuery } from "./adapters/postgres-files.ts"
export { createSupabaseStorage, storageObjectName } from "./adapters/supabase-storage.ts"
export type { SupabaseStorageOptions } from "./adapters/supabase-storage.ts"

export { WEB_FETCH_MAX_CHARS, WEB_FETCH_TIMEOUT_MS, webFetch } from "./tools/web-fetch.ts"
export type { WebFetchInput } from "./tools/web-fetch.ts"
export {
  WEB_SEARCH_MAX_RESULTS,
  WEB_SEARCH_TIMEOUT_MS,
  parseDuckDuckGoResults,
  unwrapDuckDuckGoUrl,
  webSearch,
} from "./tools/web-search.ts"
export type { WebSearchResult } from "./tools/web-search.ts"
export { inboxShareKit, renderShareKit, shareKitProblems, factsLine, overlap } from "./tools/inbox-share-kit.ts"
export { inboxCommentKit, renderCommentKit, commentKitProblems, spamReason } from "./tools/inbox-comment-kit.ts"
export type { ShareKitGroup, DroppedGroup } from "./tools/inbox-share-kit.ts"
export { groupInspect, inspectGroup, factsFromResults, guessLanguage, parseMembers, parsePostsPerDay, parsePrivacy } from "./tools/group-inspect.ts"
export type { GroupFacts } from "./tools/group-inspect.ts"
export {
  BLACKBOARD_KIND,
  BLACKBOARD_MIME_TYPE,
  blackboardPath,
  blackboardRead,
  blackboardWrite,
} from "./tools/blackboard.ts"
export type { BlackboardEntry } from "./tools/blackboard.ts"
export {
  BRAND_PASS_SCORE,
  BRAND_PROFILE_JSON,
  BRAND_PROFILE_MD,
  brandAnalyze,
  brandCheck,
  brandSection,
  loadBrandProfile,
  normalizeProfile,
  renderProfileMarkdown,
  saveBrandProfile,
  scoreDraft,
} from "./tools/brand.ts"
export type { BrandCheckResult, BrandProfile, ChannelExample } from "./tools/brand.ts"
export {
  BRAND_HISTORY_FOLDER,
  BRAND_LOGO_FOLDER,
  emptyProfile,
  getAt,
  setAt,
  mergeAnalyzed,
  missingFields,
  parseSavedProfile,
  withOnePrimary,
} from "./brand-profile.ts"
export type { BrandCustomSection, BrandIdentity, BrandLogo, LogoVariant } from "./brand-profile.ts"
export { brandCreate, safeColours, strategySections, wordmarkSvg } from "./tools/brand-create.ts"
export { crewMention } from "./tools/crew.ts"
export type { Handoff } from "./tools/crew.ts"
export {
  PLACEHOLDER_IMAGE_BASE,
  createMediaGenerateTool,
  mediaGenerate,
  placeholderImageUrl,
} from "./tools/media.ts"
export type {
  MediaAspect,
  MediaGenerateOptions,
  MediaGenerator,
  MediaGeneratorResult,
  MediaRequest,
  MediaResult,
} from "./tools/media.ts"
export { approvalsCreate } from "./tools/approvals.ts"
export { brainRecordLesson, brainRequestChange, brainSearch } from "./tools/brain.ts"
export type { BrainSearchResult } from "./tools/brain.ts"
export * from "./brain.ts"

import { approvalsCreate } from "./tools/approvals.ts"
import { brandAnalyze, brandCheck } from "./tools/brand.ts"
import { brandCreate } from "./tools/brand-create.ts"
import { brainRecordLesson, brainRequestChange, brainSearch } from "./tools/brain.ts"
import { blackboardRead, blackboardWrite } from "./tools/blackboard.ts"
import { crewMention } from "./tools/crew.ts"
import { mediaGenerate } from "./tools/media.ts"
import { inboxShareKit } from "./tools/inbox-share-kit.ts"
import { inboxCommentKit } from "./tools/inbox-comment-kit.ts"
import { groupInspect } from "./tools/group-inspect.ts"
import { webFetch } from "./tools/web-fetch.ts"
import { webSearch } from "./tools/web-search.ts"
import type { Tool } from "./types.ts"

/** Every built-in tool, in the order the runtime registers them. */
export const BUILTIN_TOOLS: readonly Tool[] = [
  webFetch,
  webSearch,
  groupInspect,
  inboxShareKit,
  inboxCommentKit,
  blackboardRead,
  blackboardWrite,
  crewMention,
  mediaGenerate,
  approvalsCreate,
  brandAnalyze,
  brandCreate,
  brandCheck,
  brainSearch,
  brainRequestChange,
  brainRecordLesson,
]
export { createVideoRenderTool, reviewMarkdown as videoReviewMarkdown, withBrand as videoWithBrand } from "./tools/video.ts"
export type { VideoRenderer, VideoRenderOptions, VideoResult } from "./tools/video.ts"
export { chromiumLaunchOptions, createBrandImageGenerator, createSupabaseFileUploader, createSupabaseImageUploader, createSupabaseLogoReader, renderPostPng, themeFor } from "./tools/media-render.ts"
export type { FileUploader, ImageUploader, RenderedImage, SupabaseImageUploadOptions } from "./tools/media-render.ts"
export { createWebAuditTools, WEBSITE_AUDIT_KEY } from "./tools/web-audit.ts"
export type { AuditFinding, AuditSection, WebsiteAudit } from "./tools/web-audit.ts"
export { BRAND, DEFAULT_THEME, LAYOUTS, postImageHtml, themeFromBrand, contrast } from "./templates/post-image.ts"
export { noteHtml, noteLines } from "./templates/note.ts"
export { DOODLE_LAYOUTS, POSES, FACES, PROPS, doodleHtml, parseScene } from "./templates/doodle.ts"
export type { DoodleLayout, DoodleScene } from "./templates/doodle.ts"
export type { PostLayout, PostTheme, PostImageContent } from "./templates/post-image.ts"
