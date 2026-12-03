import type { NextConfig } from "next";

// The browser only ever talks to this app's own origin; these paths are proxied to the Express
// backend, so session cookies stay first-party and no CORS is involved (locally and on Vercel).
const backend = (process.env.BACKEND_URL || "http://localhost:2002").replace(/\/+$/, "");
const proxied = ["/auth/:path*", "/api/labels/:path*", "/api/phishtrace/:path*", "/api/model-providers", "/api/model-providers/:path*"];

const nextConfig: NextConfig = {
  async rewrites() {
    return proxied.map(source => ({ source, destination: `${backend}${source}` }));
  },
  async headers() {
    return [
      { source: "/auth/:path*", headers: [{ key: "Cache-Control", value: "no-store, private" }] },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
    ];
  },
};

export default nextConfig;
