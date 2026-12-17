import { createHash, timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";
import { z } from "zod";

/**
 * On-demand cache invalidation, called only by the API after an admin write (contract:
 * Revalidation). The only Next route handler in the shop. POST only: Next answers 405 to any other
 * method because no other handler is exported. It marks tags stale and does nothing else; pages
 * re-render lazily on their next visit.
 */

const TAG_RE =
  /^(categories|settings|home|products|product:[a-z0-9-]+|category:[a-z0-9-]+)$/;

const bodySchema = z.object({
  tags: z.array(z.string().regex(TAG_RE)).min(1).max(50),
});

/** Constant-time compare. Hashing first gives equal-length buffers without leaking the length. */
function secretMatches(given: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-revalidate-secret"))) {
    return Response.json({ detail: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ detail: "Body must be JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ detail: "Invalid tags" }, { status: 400 });
  }

  const tags = [...new Set(parsed.data.tags)];
  for (const tag of tags) revalidateTag(tag);
  return Response.json({ revalidated: tags });
}
