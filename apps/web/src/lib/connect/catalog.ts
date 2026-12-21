// What each connectable platform lets the crew do, and the OAuth scopes each
// capability needs. Shared by the Connections UI (client) and the connect
// routes (server), so the modal never promises a capability the routes do not
// ask for. No secrets and no Node APIs here: this file ships to the browser.

/** Google "Posting calendar": only calendars the app creates (never the owner's own). */
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created"

/** Opens one Google calendar by id in Google Calendar (web and the phone app's link handler). */
export function googleCalendarUrl(calendarId: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calendarId)}`
}

export const CONNECT_PROVIDERS = ["linkedin", "facebook", "google"] as const
export type ConnectProvider = (typeof CONNECT_PROVIDERS)[number]

export function isConnectProvider(value: unknown): value is ConnectProvider {
  return typeof value === "string" && (CONNECT_PROVIDERS as readonly string[]).includes(value)
}

export type CapabilityGroup = "analyze" | "manage"

export type Capability = {
  id: string
  label: string
  detail: string
  group: CapabilityGroup
  /** The crew members that use it. */
  agents: string[]
  /** Every action waits for the owner's approval in the Inbox. */
  approval: boolean
  /** OAuth scopes this capability needs (on top of the provider's base scopes). */
  scopes: string[]
  /** Ticked when the modal opens. */
  defaultOn: boolean
  /** False: shown as "coming later" and never requested. */
  available: boolean
  /** Why it is not available yet, or a caveat. */
  note?: string
}

/** Something the crew helps with but a person does by hand (no API access). */
export type ManualCapability = { label: string; detail: string; agents: string[] }

export type ProviderInfo = {
  id: ConnectProvider
  name: string
  /** Shown under the name on the card when not connected. */
  tagline: string
  /** Who signs in: "your personal profile", "the Pages you manage"… */
  account: string
  kind: "personal" | "page"
  /** Always requested (identity). */
  baseScopes: string[]
  /** Scope separator in the authorize URL. */
  scopeSeparator: " " | ","
  capabilities: Capability[]
  manual: ManualCapability[]
  wontDo: string[]
  /** Access tokens last this long and cannot be refreshed (LinkedIn: 60 days). */
  tokenDays?: number
  /** Warn this many days before `expires_at`. */
  warnDays: number
  /** Bring your own keys: what a workspace may paste. */
  byo: {
    oauthApp: { idLabel: string; secretLabel: string; help: string; links: ConsoleLink[] }
    pageToken?: { help: string; links: ConsoleLink[]; pageIdHint: string }
    /** Where in the developer console the redirect URL goes. */
    redirectHint: string
  }
  /** Where the owner creates the developer app. */
  consoleUrl: string
}

/** A link to the provider's developer console, opened in a new tab next to the own-keys fields. */
export type ConsoleLink = { label: string; url: string }

export const PROVIDERS_INFO: Record<ConnectProvider, ProviderInfo> = {
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    tagline: "Post to your personal profile after you approve each post.",
    account: "your personal LinkedIn profile",
    kind: "personal",
    baseScopes: ["openid", "profile", "email"],
    scopeSeparator: " ",
    capabilities: [
      {
        id: "profile",
        label: "Know who you are",
        detail: "Read your name, photo and email so posts show the right author.",
        group: "analyze",
        agents: ["Zip"],
        approval: false,
        scopes: [],
        defaultOn: true,
        available: true,
      },
      {
        id: "publish",
        label: "Post to your profile",
        detail: "Publish text, link and image posts the crew drafted.",
        group: "manage",
        agents: ["Zip"],
        approval: true,
        scopes: ["w_member_social"],
        defaultOn: true,
        available: true,
      },
      {
        id: "comments",
        label: "Read and answer comments",
        detail: "Draft replies to comments on your posts.",
        group: "manage",
        agents: ["Coco"],
        approval: true,
        scopes: [],
        defaultOn: false,
        available: false,
        note: "Coming later: needs LinkedIn's Community Management approval.",
      },
      {
        id: "analytics",
        label: "Post analytics",
        detail: "Reach and engagement of your posts for the weekly report.",
        group: "analyze",
        agents: ["Scout"],
        approval: false,
        scopes: [],
        defaultOn: false,
        available: false,
        note: "Coming later: needs LinkedIn's Community Management approval.",
      },
      {
        id: "company_page",
        label: "Company Page",
        detail: "Post and read stats on a LinkedIn Company Page.",
        group: "manage",
        agents: ["Zip", "Scout"],
        approval: true,
        scopes: [],
        defaultOn: false,
        available: false,
        note: "Coming later: needs LinkedIn's Community Management approval.",
      },
    ],
    manual: [],
    wontDo: [
      "Post anything you have not approved in the Inbox.",
      "Read your feed, messages or connections.",
      "Like, comment or connect with people on your behalf.",
    ],
    tokenDays: 60,
    warnDays: 7,
    byo: {
      oauthApp: {
        idLabel: "Client ID",
        secretLabel: "Client Secret",
        help: "From your app at linkedin.com/developers (Auth tab), with Sign In with LinkedIn using OpenID Connect and Share on LinkedIn added.",
        links: [
          { label: "Open your LinkedIn apps", url: "https://www.linkedin.com/developers/apps" },
          { label: "Create an app", url: "https://www.linkedin.com/developers/apps/new" },
        ],
      },
      redirectHint: "Paste it in your app: Auth > OAuth 2.0 settings > Authorized redirect URLs.",
    },
    consoleUrl: "https://www.linkedin.com/developers/apps",
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    tagline: "Publish to your Pages, read reach and draft replies to comments.",
    account: "the Facebook Pages you manage",
    kind: "page",
    baseScopes: ["pages_show_list"],
    scopeSeparator: ",",
    capabilities: [
      {
        id: "analyze",
        label: "Page insights",
        detail: "Read your Page posts, reach and engagement for the weekly report.",
        group: "analyze",
        agents: ["Scout"],
        approval: false,
        scopes: ["pages_read_engagement", "read_insights"],
        defaultOn: true,
        available: true,
      },
      {
        id: "publish",
        label: "Publish posts",
        detail: "Post approved drafts (text, link, photo) to the Pages you pick, now or scheduled.",
        group: "manage",
        agents: ["Zip"],
        approval: true,
        scopes: ["pages_manage_posts", "pages_read_engagement"],
        defaultOn: true,
        available: true,
      },
      {
        id: "comments",
        label: "Comments",
        detail: "Read comments on your Page posts and reply with drafts you approve.",
        group: "manage",
        agents: ["Coco"],
        approval: true,
        scopes: ["pages_read_user_content", "pages_manage_engagement"],
        defaultOn: true,
        available: true,
      },
      {
        id: "messages",
        label: "Messenger (optional)",
        detail: "Read messages people send your Page and answer with drafts you approve.",
        group: "manage",
        agents: ["Closer"],
        approval: true,
        scopes: ["pages_messaging"],
        defaultOn: false,
        available: true,
      },
    ],
    manual: [
      {
        label: "Facebook Groups",
        detail: "Facebook no longer lets any app post in Groups. The crew drafts group posts, you post them by hand.",
        agents: ["Coco"],
      },
    ],
    wontDo: [
      "Post anything you have not approved in the Inbox.",
      "Post to your personal timeline or in Groups.",
      "Read your private messages (only your Page's, and only if you tick Messenger).",
    ],
    warnDays: 7,
    byo: {
      oauthApp: {
        idLabel: "App ID",
        secretLabel: "App Secret",
        help: "From your Meta app at developers.facebook.com (App settings > Basic), with Facebook Login for Business added.",
        links: [
          { label: "Open your Meta apps", url: "https://developers.facebook.com/apps/" },
          { label: "Create an app", url: "https://developers.facebook.com/apps/creation/" },
        ],
      },
      pageToken: {
        help: "A Page access token (from Graph API Explorer or your system user) and the Page ID. The crew posts to that Page only.",
        links: [
          { label: "Open Graph API Explorer", url: "https://developers.facebook.com/tools/explorer/" },
          { label: "Check a token", url: "https://developers.facebook.com/tools/debug/accesstoken/" },
        ],
        pageIdHint: "On your Page: About > Page transparency.",
      },
      redirectHint: "Paste it in your app: Facebook Login for Business > Settings > Valid OAuth Redirect URIs.",
    },
    consoleUrl: "https://developers.facebook.com/apps",
  },
  google: {
    id: "google",
    name: "Google Drive",
    tagline: "Share the files you pick with the crew; it saves its work to your Drive.",
    account: "your Google account",
    kind: "personal",
    baseScopes: ["openid", "email", "profile"],
    scopeSeparator: " ",
    capabilities: [
      {
        id: "drive_read",
        label: "Read files you pick",
        detail: "The brief, brand docs, manuscript or cover images you choose with the Google file picker.",
        group: "analyze",
        agents: ["Ollie", "Inky"],
        approval: false,
        scopes: ["https://www.googleapis.com/auth/drive.file"],
        defaultOn: true,
        available: true,
      },
      {
        id: "drive_write",
        label: "Save the crew's work",
        detail: "Create new files (reports, drafts, content calendars) in your Drive. It only edits files it created.",
        group: "manage",
        agents: ["Ollie", "Scout"],
        approval: false,
        scopes: ["https://www.googleapis.com/auth/drive.file"],
        defaultOn: true,
        available: true,
      },
      {
        id: "calendar",
        label: "Posting calendar",
        detail: "Your phone reminds you 15 minutes before each post goes out or each group post to share by hand.",
        group: "manage",
        agents: ["Zip"],
        approval: false,
        scopes: [GOOGLE_CALENDAR_SCOPE],
        defaultOn: true,
        available: true,
        note: "Adds approved posts with a time to a separate 'Revenues Rocket' calendar. We cannot read your other calendars.",
      },
    ],
    manual: [],
    wontDo: [
      "See the rest of your Drive: only the files you pick or the crew created.",
      "Read your Gmail, your contacts or your other calendars.",
      "Invite anyone to an event, or delete or share your files.",
    ],
    warnDays: 7,
    byo: {
      oauthApp: {
        idLabel: "Client ID",
        secretLabel: "Client Secret",
        help: "An OAuth client (Web application) from console.cloud.google.com > APIs & Services > Credentials, with the Drive and Calendar APIs enabled.",
        links: [
          { label: "Open Credentials", url: "https://console.cloud.google.com/apis/credentials" },
          { label: "Create an OAuth client", url: "https://console.cloud.google.com/apis/credentials/oauthclient" },
          { label: "Enable the Drive API", url: "https://console.cloud.google.com/apis/library/drive.googleapis.com" },
          { label: "Enable the Calendar API", url: "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" },
        ],
      },
      redirectHint: "Paste it in your OAuth client: Authorized redirect URIs.",
    },
    consoleUrl: "https://console.cloud.google.com/apis/credentials",
  },
}

/** The capability ids a request may ask for: known, available, de-duplicated. */
export function cleanCapabilities(provider: ConnectProvider, requested: readonly string[]): string[] {
  const info = PROVIDERS_INFO[provider]
  const wanted = new Set(requested)
  return info.capabilities.filter((c) => c.available && wanted.has(c.id)).map((c) => c.id)
}

/** The scopes for the picked capabilities, base scopes first, no duplicates. */
export function scopesFor(provider: ConnectProvider, capabilities: readonly string[]): string[] {
  const info = PROVIDERS_INFO[provider]
  const picked = new Set(cleanCapabilities(provider, capabilities))
  const scopes = [...info.baseScopes]
  for (const c of info.capabilities) {
    if (!picked.has(c.id)) continue
    for (const s of c.scopes) if (!scopes.includes(s)) scopes.push(s)
  }
  return scopes
}

/** The picked capabilities whose scopes were all granted (a user may untick some at the provider). */
export function grantedCapabilities(
  provider: ConnectProvider,
  requested: readonly string[],
  grantedScopes: readonly string[] | null,
): string[] {
  const picked = cleanCapabilities(provider, requested)
  if (grantedScopes === null) return picked
  const granted = new Set(grantedScopes)
  const info = PROVIDERS_INFO[provider]
  return picked.filter((id) => info.capabilities.find((c) => c.id === id)!.scopes.every((s) => granted.has(s)))
}

export type ConnectionStatus = "connected" | "limited" | "needs_attention" | "expired" | "revoked"

/** The status a card shows: an expiry within `warnDays` turns a connection into "needs attention". */
export function effectiveStatus(
  row: { status: string; expires_at: string | null },
  warnDays: number,
  now: Date = new Date(),
): ConnectionStatus {
  const status = row.status as ConnectionStatus
  if (status === "revoked") return "revoked"
  if (row.expires_at) {
    const left = Date.parse(row.expires_at) - now.getTime()
    if (left <= 0) return "expired"
    if (left <= warnDays * 86_400_000 && status === "connected") return "needs_attention"
  }
  return status
}

/** Whole days until `expires_at` (0 when past), or null without an expiry. */
export function daysLeft(expiresAt: string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now.getTime()) / 86_400_000))
}

/** Plain-English text for the `?connect_error=` codes the routes redirect with. */
export const CONNECT_ERRORS: Record<string, string> = {
  not_configured: "This platform is not set up yet: the app owner must add its app keys (or paste your own under For developers).",
  no_encryption_key: "Connections are not set up yet: the app owner must set CONNECTIONS_ENCRYPTION_KEY on the server.",
  not_signed_in: "Sign in first, then connect again.",
  not_member: "You are not a member of this project.",
  bad_state: "The sign-in link expired or was already used. Please try again.",
  denied: "You cancelled at the platform, so nothing was connected.",
  exchange_failed: "The platform did not accept the sign-in. Please try again.",
  no_pages: "Facebook returned no Pages. Make sure you picked at least one Page you manage.",
  no_capabilities: "Pick at least one thing the crew may do.",
  not_connected: "Connect Google Drive first, with \"Read files you pick\" ticked.",
  needs_reconnect: "Google stopped accepting the connection. Reconnect Google Drive and try again.",
  no_picker_key: "The Google file picker is not set up: the app owner must set NEXT_PUBLIC_GOOGLE_PICKER_API_KEY.",
  picker_failed: "The Google file picker could not open. Please try again.",
  server: "Something went wrong on our side. Please try again.",
}

export function connectErrorText(code: string | null | undefined): string {
  if (!code) return CONNECT_ERRORS.server!
  return CONNECT_ERRORS[code] ?? CONNECT_ERRORS.server!
}
