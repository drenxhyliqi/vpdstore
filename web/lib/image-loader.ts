"use client";

import type { ImageLoaderProps } from "next/image";

import { IMAGE_PLACEHOLDER, isAllowedImageUrl, isCloudinaryImageUrl } from "./image-url";

/**
 * Global next/image loader (set in next.config.ts), so Vercel's image optimizer is never used.
 * - Cloudinary URLs: Cloudinary resizes and picks the format (f_auto, q_auto, c_limit = never upscale).
 * - Local files in /public: served as-is; they are already sized WebP. The `w` query only gives each
 *   srcset entry a distinct URL (static files ignore it), which next/image requires of a loader.
 * - Anything else (see `./image-url`): never hotlinked and never thrown, because this runs during
 *   render and one bad URL must not fail a static page. It becomes a neutral local placeholder.
 */
const UPLOAD_SEGMENT = "/image/upload/";

const withWidth = (src: string, width: number) =>
  `${src}${src.includes("?") ? "&" : "?"}w=${width}`;

export default function imageLoader({ src, width, quality }: ImageLoaderProps): string {
  if (!isAllowedImageUrl(src)) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`imageLoader: unsupported image URL, showing the placeholder: ${src}`);
    }
    return withWidth(IMAGE_PLACEHOLDER, width);
  }
  if (isCloudinaryImageUrl(src)) {
    const q = quality ? `q_${quality}` : "q_auto";
    const transform = `f_auto,${q},c_limit,w_${width}`;
    // The first `/image/upload/` is the one right after the cloud name (checked by isAllowedImageUrl).
    return src.replace(UPLOAD_SEGMENT, `${UPLOAD_SEGMENT}${transform}/`);
  }
  return withWidth(src, width);
}
