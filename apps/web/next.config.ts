import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { packageTokenizer } from "./scripts/package-tokenizer";
import { tokenizerFiles } from "./src/lib/website-agent/tokenizer-pin";

// The standalone WorkOptional demo uses Next routing locally and on Vercel.
// Static export cannot include the dynamic routes or run under next start.
const shouldExport = (phase: string) =>
  process.env.NEXT_PUBLIC_MOCK !== "1" &&
  process.env.VERCEL !== "1" &&
  phase === PHASE_PRODUCTION_BUILD;

const makeConfig = (staticExport: boolean): NextConfig => ({
  ...(process.env.NEXT_PUBLIC_BOOK2_REHEARSAL ? { devIndicators: false as const } : {}),
  output: staticExport ? "export" : undefined,
  images: { unoptimized: true },
  // The public marketing documents own their CSS, scripts and CSP. Route
  // workspace slugs only after all real Next pages and public files.
  ...(!staticExport && {
    async redirects() {
      return [
        { source: "/", destination: "/workoptional-ai/the-ten-commandments-for-the-ai-age?thread=11111111-1111-4111-8111-111111111101", permanent: false },
      ]
    },
    async rewrites() {
      return {
        beforeFiles: [
          { source: "/landing", destination: "/index.html" },
          { source: "/brand-kit", destination: "/brand-kit/index.html" },
          { source: "/login", destination: "/workoptional-ai" },
        ],
        afterFiles: [],
        fallback: [
          { source: "/:org([a-z0-9-]+)/:project([a-z0-9-]+)", destination: "/app" },
          { source: "/:org([a-z0-9-]+)", destination: "/app" },
        ],
      }
    },
  }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
});

export default async function config(phase: string): Promise<NextConfig> {
  const nextConfig = makeConfig(shouldExport(phase));
  if (process.env.VERCEL !== "1" || process.env.RR_CONTEXT_MODE === "off") return nextConfig;
  if (phase === PHASE_PRODUCTION_BUILD) await packageTokenizer();
  return {
    ...nextConfig,
    outputFileTracingIncludes: {
      "/api/widget": [...tokenizerFiles],
      "/api/widget/{stream,preview}": [...tokenizerFiles],
      "/api/website-agent/{inbox,qa}": [...tokenizerFiles],
    },
  };
}
