import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const root = fileURLToPath(new URL("../../", import.meta.url));
const apiOrigin = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: root,
  turbopack: { root },
  experimental: { proxyTimeout: 55_000, proxyClientMaxBodySize: "32mb" },
  transpilePackages: ["@ai-business-analyst/shared"],
  async rewrites() {
    // Vercel Services routes /api requests to FastAPI at the project level.
    // Keep this proxy for local development, where the API runs on port 8000.
    if (process.env.VERCEL) return [];
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default config;
