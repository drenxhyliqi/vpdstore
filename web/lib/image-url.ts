/**
 * The one rule for which image URLs the storefront renders (contract: Conventions, image URLs).
 * Used by the next/image loader and by the API mappers, so both accept exactly the same set:
 * - site-relative paths to files in `web/public` (a single leading `/`, e.g. `/demo-products/x.webp`);
 * - `https://res.cloudinary.com/<cloud>/image/upload/...`, where `<cloud>` must equal
 *   `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` when that is set (any cloud when it is not).
 * Everything else (other hosts, `http:`, protocol-relative `//host`, `/\host`, `javascript:`,
 * `data:`, control characters) is rejected. Pure and never throws: safe during a static render.
 */

const CLOUDINARY_HOST = "res.cloudinary.com";
/** Must be written out in full so Next inlines it into the client bundle. */
const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() || null;

/** Small neutral grey file in `web/public`, matching the components' own empty-image look. */
export const IMAGE_PLACEHOLDER = "/image-placeholder.svg";

/** Whitespace, control characters and backslashes never appear in a URL we produce. */
const UNSAFE_CHARS = /[\s\u0000-\u001f\u007f\\]/;

function isLocalPath(src: string): boolean {
  return src.startsWith("/") && !src.startsWith("//");
}

function isCloudinaryUpload(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.hostname !== CLOUDINARY_HOST) return false;
  if (url.port || url.username || url.password) return false;
  const [, cloud, kind, delivery] = url.pathname.split("/");
  if (!cloud || kind !== "image" || delivery !== "upload") return false;
  return CLOUD_NAME === null || cloud === CLOUD_NAME;
}

/** True when the storefront may render `src` (see the rule above). */
export function isAllowedImageUrl(src: string): boolean {
  if (!src || UNSAFE_CHARS.test(src)) return false;
  return isLocalPath(src) || isCloudinaryUpload(src);
}

/** For mappers: the URL when allowed, otherwise `null` (components then show their placeholder). */
export function safeImageUrl(src: string | null | undefined): string | null {
  return typeof src === "string" && isAllowedImageUrl(src) ? src : null;
}

/** True for an allowed Cloudinary URL (the loader adds a transformation to those). */
export function isCloudinaryImageUrl(src: string): boolean {
  return isAllowedImageUrl(src) && !isLocalPath(src);
}
