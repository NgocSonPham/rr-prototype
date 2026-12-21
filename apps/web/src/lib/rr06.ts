import { IS_RELEASE } from "@/lib/release"
export const RR06_ENABLED = !IS_RELEASE && process.env.NEXT_PUBLIC_RR06 !== "0"
export const RR06_FILES = RR06_ENABLED && process.env.NEXT_PUBLIC_RR06_FILES !== "0"
