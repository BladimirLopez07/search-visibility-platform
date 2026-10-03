import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@svp/db", "@svp/core"],
};

export default nextConfig;
