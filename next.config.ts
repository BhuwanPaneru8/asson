import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
/**
 * What a page may load, and where it may send forms. Scripts: ours plus the three ad/analytics tags shoppers can
 * agree to (components/site/marketing.tsx). Inline scripts are allowed because Next streams page data in them; a
 * nonce would close that, at the cost of never serving a prerendered page. Images: any https (products may use photo links).
 * Adding a payment provider or a tag? Add its hosts here or the browser blocks it.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://connect.facebook.net https://analytics.tiktok.com https://www.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws:" : ""} https://www.facebook.com https://connect.facebook.net https://*.tiktok.com https://*.tiktokw.us https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`,
  "frame-src 'self' https://www.facebook.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self' https://epay.esewa.com.np https://rc-epay.esewa.com.np https://*.khalti.com https://accounts.google.com https://www.facebook.com",
].join("; ");

const nextConfig: NextConfig = {
  // separate build folders let E2E tests run a production build next to the dev server
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Classic caching model: pages render per request; hot catalogue queries use unstable_cache + tags.
  cacheComponents: false,
  poweredByHeader: false,
  // self-hosted: `.next/standalone` holds server.js + only the node_modules it needs (see deploy/)
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  env: { ASSON_ENV: process.env.ASSON_ENV ?? "", ASSON_RELEASE: process.env.ASSON_RELEASE ?? process.env.GITHUB_SHA?.slice(0, 7) ?? "dev" },
  images: {
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.ASSON_ENV === "staging" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
