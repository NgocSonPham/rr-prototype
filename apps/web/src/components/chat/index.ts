import "./chat-tokens.css"

export {
  ChatComposer,
  computeAutoGrow,
  computeMentionMenuPosition,
  isImeComposing,
  shouldSubmitComposerKey,
  type ChatComposerProps,
  type MentionMenuPosition,
} from "./ChatComposer"
export { ChatReplyBanner } from "./ChatReplyBanner"
export { ChatAttachmentTray } from "./ChatAttachmentTray"
export { ChatContextMeter, contextMeterColor } from "./ChatContextMeter"
export { ChatMarkdown, safeHref, stripReasoning } from "./ChatMarkdown"
export {
  ChatMentionPill,
  ChatMessageActions,
  ChatReactionPicker,
  ChatReactionBadge,
  ChatInlineConfirm,
  ChatScrollToBottom,
  computeFloatingPopoverPosition,
  type FloatingPopoverPosition,
} from "./ChatMessagePrimitives"
export { ChatSplitPanel } from "./ChatSplitPanel"
export { ChatArtifactCard, type ChatArtifactCardProps } from "./ChatArtifactCard"
export { ChatBackgroundJobBar, type ChatBackgroundJobBarProps } from "./ChatBackgroundJobBar"
export { ChatSystemJoin, type ChatSystemJoinProps } from "./ChatSystemJoin"
export {
  ChatApprovalCard,
  type ChatApprovalCardProps,
  type ChatApprovalMetaItem,
} from "./ChatApprovalCard"
export {
  extractDocumentArtifact,
  formatArtifactBytes,
  slugifyFilename,
  type DetectedArtifact,
  type DocumentArtifactKind,
} from "./artifact-utils"
export {
  encodeMultiAgentAnswer,
  decodeMultiAgentAnswer,
  formatMultiAgentForContext,
  formatMultiAgentForCopy,
  formatMultiAgentForPreview,
  type AgentContribution,
} from "./multi-agent-utils"
export {
  ChatImageViewer,
  ANNOTATION_COLORS,
  clampNormalized,
  toNormalizedPoint,
  makeAnnotatedFilename,
  pushAnnotation,
  undoAnnotation,
  clearAnnotations,
  classifyAttachmentStrategy,
  computeExportDimensions,
  drawAnnotationsOnContext,
  type ChatImageViewerProps,
  type ImagePoint,
  type AnnotateTool,
  type ImageAnnotation,
  type ImageZoomMode,
} from "./ChatImageViewer"
export {
  detectMentionTrigger,
  extractMentionIds,
  filterMentionAgents,
  insertAtCursor,
  insertMentionToken,
  pruneMentionIds,
  splitMentionSegments,
  draftStorageKeys,
  hasUnsentDraft,
  type MentionTrigger,
  type MentionSegment,
} from "./mention-utils"
export {
  CHAT_REACTIONS,
  type ChatAgent,
  type ChatDraft,
  type ChatAttachmentItem,
  type ChatComposerActionMode,
  type ChatReplyQuote,
  type ChatContextMeterProps,
  type ChatTabItem,
  type ChatReaction,
} from "./types"
