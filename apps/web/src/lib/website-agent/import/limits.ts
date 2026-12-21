// Bundle identity and the aggregate upload cap. Kept free of Node imports so
// the browser screen and the server parser read the same numbers.

export const BUNDLE_FORMAT = "rr-agent-bundle"
export const BUNDLE_VERSION = 1
export const BUNDLE_MAX_BYTES = 2_000_000