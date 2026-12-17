"use client";

import type { ImageLoaderProps } from "next/image";

/**
 * Global next/image loader (set in next.config.ts), so Vercel's image optimizer is never used.
 * - Cloudinary URLs: Cloudinary resizes and picks the format (f_auto, q_auto, c_limit = never upscale).
 * - Local files in /public: served as-is; they are already sized WebP. The `w` query only gives each
 *   srcset entry a distinct URL (static files ignore it), which next/image requires of a loader.
 */
const UPLOAD_SEGMENT = "/image/upload/";

export default function imageLoader({ src, width, quality }: ImageLoaderProps): string {
  if (src.startsWith("https://res.cloudinary.com/") && src.includes(UPLOAD_SEGMENT)) {
    const q = quality ? `q_${quality}` : "q_auto";
    const transform = `f_auto,${q},c_limit,w_${width}`;
    return src.replace(UPLOAD_SEGMENT, `${UPLOAD_SEGMENT}${transform}/`);
  }
  if (src.startsWith("/")) {
    return `${src}${src.includes("?") ? "&" : "?"}w=${width}`;
  }
  // Any other remote host is not allowed: fail loudly in development instead of hotlinking.
  throw new Error(`imageLoader: unsupported image host for ${src}`);
}
