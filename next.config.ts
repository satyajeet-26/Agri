import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.7"],
  reactStrictMode: true,
  experimental: {
    cpus: 1,
    agentUpgrade: "security",
  },
};

export default nextConfig;
