// Plain-English messages for every error code the knowledge API returns.
// The browser shows `message`; `error` is the stable code.

/** Codes stored on a failed upload row (`error`) and shown in the overlay and history. */
export const UPLOAD_ERRORS: Record<string, string> = {
  unsupported_type: "Only .md, .txt, .pdf and .docx files can be imported.",
  too_large: "The file is larger than 10 MB.",
  empty_file: "The file is empty.",
  type_mismatch: "The file's contents do not match its type. Save it again as .md, .txt, .pdf or .docx.",
  unreadable_file: "The file could not be read. It may be damaged or password-protected.",
  too_many_pages: "The PDF has more than 300 pages. Split it into smaller files.",
  no_text: "No text was found in the file. Scanned PDFs (pictures of text) are not supported yet.",
  file_missing: "The file did not finish uploading. Upload it again.",
  timed_out: "Reading the file took too long. Try again.",
  processing_failed: "The file could not be converted. Try again.",
}

export const KNOWLEDGE_MESSAGES: Record<string, string> = {
  ...UPLOAD_ERRORS,
  not_signed_in: "Sign in again to continue.",
  not_member: "You do not have access to this project.",
  not_active_workspace: "The active project changed. Reopen this screen in the project you are working in.",
  agent_not_found: "That assistant is not in this project.",
  item_not_found: "That knowledge item is not in the draft.",
  not_in_live: "That item is not in the published version, so there is nothing to restore.",
  forbidden: "Your role can view knowledge but not change it.",
  draft_conflict: "Someone changed the knowledge in the meantime. The latest version is shown; make your change again.",
  invalid_item: "Check the item: some fields are missing or too long.",
  invalid_request: "The request could not be read.",
  invalid_file_name: "The file needs a name.",
  rate_limited: "Too many imports in the last hour. Try again later.",
  import_busy: "Other imports are still being read. Wait for them to finish.",
  upload_not_found: "That upload is not in this assistant's history.",
  upload_not_ready: "That import is not ready to add: it is still being read, or was already added or discarded.",
  upload_busy: "That file is already being read.",
  knowledge_failed: "The knowledge could not be loaded or saved. Try again.",
  import_failed: "The import could not be completed. Try again.",
}

export function messageFor(code: string): string {
  return KNOWLEDGE_MESSAGES[code] ?? KNOWLEDGE_MESSAGES.knowledge_failed!
}
