import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// packages
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { withBotId } from "botid/next/config";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

// routes
import { DynamicpublicRoutes } from "./routes";

// botid hardcodes its challenge prefix and doesn't export it. routes.ts lists it as public so
// guests reach the challenge; if a botid upgrade changes it, proxy.ts would send every guest's
// challenge to /login. runs on every `next build`, local and vercel, whatever the build command
function checkBotIdPrefix() {
  const uuid = /^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const prefix = DynamicpublicRoutes.find((route) => uuid.test(route));
  const dist = path.join(process.cwd(), "node_modules", "botid", "dist");

  const found =
    !!prefix &&
    readdirSync(dist, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(m?js)$/.test(file))
      .some((file) =>
        readFileSync(path.join(dist, file), "utf8").includes(`"${prefix}/`),
      );

  if (!found)
    throw new Error(
      `[botid] the challenge prefix ${prefix ?? "(missing)"} in routes.ts (DynamicpublicRoutes) ` +
        "was not found in node_modules/botid: the prefix changed, routes.ts must be updated. " +
        "find the new one with: grep -oE '\"/[0-9a-f-]{36}/[0-9a-f-]{36}[^\"]*\"' " +
        "node_modules/botid/dist/next/config/index.mjs",
    );
}

// the crawlers that get blocking metadata (<title>, description, canonical, robots in <head>).
// next streams metadata to every other user agent, and bots only get the static response, so
// googlebot (a "dom bot" to next) got no metadata at all on dynamic pages (articles, consultants,
// programs, scales). htmlLimitedBots replaces next's default list, so it is next's own default
// (it already covers Google-InspectionTool, Storebot-Google, AdsBot-Google,
// Mediapartners-Google, Bingbot, facebookexternalhit, …) plus Googlebot and GoogleOther. on
// vercel these user agents skip the prerender cache and get a full render. the edge matches the
// value as ^value$ without a group, which tied the first alternative to the start of the user
// agent and the last to its end (real googlebot user agents start with "Mozilla/5.0", so they
// never matched); the .*(?:…).* wrapper matches anywhere both there and in next's own test
const htmlLimitedBots = new RegExp(
  `.*(?:Googlebot|GoogleOther|${HTML_LIMITED_BOT_UA_RE.source}).*`,
  "i",
);

const nextConfig: NextConfig = {
  htmlLimitedBots,
  // npm run build:local checks the types with tsc first (scripts/build-local.mjs) and sets this
  // flag, so next skips its own pass; every other build (vercel's "build") type-checks as before
  typescript: { ignoreBuildErrors: process.env.SHWERNI_SKIP_NEXT_TYPECHECK === "1" },
  async redirects() {
    return [
      { source: "/available", destination: "/discover", permanent: true },
      { source: "/privacy", destination: "/terms", permanent: true },

      // old/bot-generated url — redirect at the edge so it never renders a page
      { source: "/index", destination: "/", permanent: true },

      // singular → plural
      { source: "/freesession", destination: "/freesessions", permanent: true },
      {
        source: "/freesession/:path*",
        destination: "/freesessions/:path*",
        permanent: true,
      },
      {
        source: "/meeting/:path*",
        destination: "/meetings/:path*",
        permanent: true,
      },
      { source: "/consultant", destination: "/consultants", permanent: true },
      {
        source: "/consultant/:path*",
        destination: "/consultants/:path*",
        permanent: true,
      },
    ];
  },
  experimental: {
    // no inlineCss: next 16 embeds the stylesheet twice (a <style> and the rsc payload), +30 KB
    // brotli per page for no lighthouse gain. no optimizeCss either: critters only works in the
    // pages router
    // viewTransition: true,
    useLightningcss: true,
    // the prerender reads the database: 8 pages at a time per worker (next's default) across the
    // build's workers opened enough connections at once that the pooler's auth timed out
    // (EAUTHTIMEOUT) and failed the build. half as many per worker, and a page that fails is tried
    // up to 3 times (next waits 0.5 s, then 1 s, with jitter, between tries)
    staticGenerationMaxConcurrency: 4,
    staticGenerationRetryCount: 3,
  },
  // reactCompiler: true,
  compiler: {
    //removeConsole: {
    //  exclude: ["error", "warn"],
    // },
  },
  cacheComponents: true,
  // headless chromium (the pleading agreement pdf): never bundled, and traced into
  // /api/internal/pleading-pdf only, with its binary, the pdf's fonts and its logo. callers reach
  // that route over http (lib/pleading-pdf/request.ts), so no other function carries chromium
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    "/api/internal/pleading-pdf": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./lib/pleading-pdf/fonts/**",
      "./lib/pleading-pdf/assets/**",
    ],
  },
  compress: true,
  images: {
    qualities: [75, 100],
    // deviceSizes: [640, 750, 1080, 1200, 1920],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31536000,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "utfs.io", // uploadthing,
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "huqzhdqiy3.ufs.sh", // uploadthing,
        pathname: "/**",
      },
    ],
  },
};

// botid: proxies its challenge script through this domain
export default withBotId((phase: string) => {
  // builds only: dev and start load this config too
  if (phase === PHASE_PRODUCTION_BUILD) checkBotIdPrefix();
  return nextConfig;
});
