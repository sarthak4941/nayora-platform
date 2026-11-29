import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  const defaultDistDir =
    phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next";

  return {
    distDir: process.env.NEXT_DIST_DIR || defaultDistDir,
    serverExternalPackages: ["node:sqlite"],
    webpack: (config, { isServer }) => {
      if (isServer) {
        config.externals = config.externals || [];
        if (Array.isArray(config.externals)) {
          config.externals.push("node:sqlite");
        }
      }
      return config;
    },
  };
}
