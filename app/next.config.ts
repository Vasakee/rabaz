import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@stellar/stellar-sdk", "@stellar/mpp", "mppx"],
};

export default nextConfig;
