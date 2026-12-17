import type { NextConfig } from "next";

/**
 * Public site URL for share links and metadata. On Vercel it falls back to the project's production
 * domain (a system env var Vercel sets at build time), so no manual setup is needed to start.
 */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3100");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SITE_URL: siteUrl },
  // Phones on the same Wi-Fi can open the dev server by the Mac's LAN address.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  poweredByHeader: false,
  // Cloudinary resizes product photos; local /public files are pre-sized. Vercel's image optimizer
  // (a metered Hobby resource) is never called. Fewer widths = fewer Cloudinary transformations.
  images: {
    loader: "custom",
    loaderFile: "./lib/image-loader.ts",
    deviceSizes: [640, 828, 1080, 1440, 1920],
    imageSizes: [96, 160, 256, 384],
  },
};

export default nextConfig;
