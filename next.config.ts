import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.7"],
  reactStrictMode: true,
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          { type: "host", value: ".*\\.vercel\\.app" },
          { type: "header", key: "accept", value: ".*text/html.*" },
        ],
        missing: [{ type: "host", value: "agri-2fsz\\.vercel\\.app" }],
        destination: "https://agri-2fsz.vercel.app/:path*",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
  experimental: {
    cpus: 1,
    agentUpgrade: "security",
  },
};

export default nextConfig;
