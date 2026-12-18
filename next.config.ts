import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // @libsql/client contains native bindings (libsql) — it must run from
  // node_modules at runtime, not be bundled by the server build.
  serverExternalPackages: ["@libsql/client", "libsql"],
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
