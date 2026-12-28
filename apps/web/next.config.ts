import path from "path";
import type { NextConfig } from "next";

const apiInternalUrl = (
  process.env.API_INTERNAL_URL || "http://127.0.0.1:5000"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "../.."),
  images: {
    // Admin-managed product images accept external URLs; unoptimized disables Next's proxy fetcher.
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/admin",
        destination: "/admin/products",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
    // Keep worker count at 1 for reliable builds on Windows and memory-constrained hosts.
    cpus: 1,
  },
};

export default nextConfig;
