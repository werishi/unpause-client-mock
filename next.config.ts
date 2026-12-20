import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// dev.local must be listed here so Next.js 16.3.8 allows cross-origin dev
// resources (HMR WebSocket) when the dev server is opened via https://dev.local.
export default function config(phase: string): NextConfig {
  return {
    allowedDevOrigins: ["dev.local"],
    // Dev-tools indicator off at the user's request; runtime error overlays still show (no config switch).
    devIndicators: false,
    // UI mock pages (design-only pages under app/ui-mock/, .claude/UI_MOCKS.md) are
    // discovered only by the dev server or by a build run with UI_MOCK=1, because the
    // extra "uimock.tsx" entry below exists only then and Next.js drops a file that
    // matches no pageExtensions entry without a warning; that exclusion is the whole
    // guard. Every route file under app/ui-mock/ must therefore be named
    // page.uimock.tsx or layout.uimock.tsx, and every helper must live in a
    // `_`-prefixed private folder with a plain .tsx or .ts name.
    // A plain page.tsx under app/ui-mock/ would be discovered by the production build
    // and ship to production, where nginx serves the exported HTML with status 200.
    // UI_MOCK=1 is for a local static preview only and must never appear in the
    // Dockerfile, CI or an .env* file: .env* files are loaded before this config is
    // evaluated, and only .dockerignore currently keeps them out of the image.
    // The decision reads the phase rather than NODE_ENV, because a NODE_ENV=production
    // left in a shell would otherwise survive `next dev`.
    pageExtensions:
      phase === PHASE_DEVELOPMENT_SERVER || process.env.UI_MOCK === "1"
        ? ["uimock.tsx", "tsx", "ts", "jsx", "js"]
        : ["tsx", "ts", "jsx", "js"],
    // output: "export" produces the out/ directory of static HTML/CSS/JS.
    // trailingSlash makes every route route/index.html, which plain static servers
    // (npx serve, python -m http.server) resolve for /route/ without rewrite rules.
    output: "export",
    trailingSlash: true,
  };
}
