import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the floating "N" dev-tools badge; compile and runtime errors still show.
  devIndicators: false,
  async headers() {
    return [
      {
        // The app itself may only be framed by itself (no clickjacking of the dashboard).
        source: "/((?!embed/|embed\\.js).*)",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      {
        // Embeds exist to be framed by customers' websites.
        source: "/embed/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
    ];
  },
  turbopack: {
    // Pin the workspace root: a stray lockfile higher up the tree would otherwise be picked.
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
