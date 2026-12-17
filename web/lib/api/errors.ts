import type { ApiErrorCode } from "./types";

const KNOWN_CODES: readonly ApiErrorCode[] = [
  "not_found",
  "out_of_stock",
  "price_changed",
  "rate_limited",
  "invalid_status_transition",
  "unauthorized",
  "forbidden",
];

/**
 * A failed API call. `status` is the HTTP status (0 = network error, timeout or abort), `code` the
 * contract's error code when the body had one, `detail` the API's message (English, for logs only:
 * customer-facing text is chosen by the UI from `status`/`code`).
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | "validation" | null;
  readonly detail: unknown;

  constructor(
    status: number,
    code: ApiErrorCode | "validation" | null,
    detail: unknown,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }

  /** True when the request was cancelled by the caller's AbortSignal (not a real failure). */
  get aborted(): boolean {
    return this.status === 0 && this.code === null && this.detail === "aborted";
  }
}

/** Builds an `ApiRequestError` from a non-2xx response; never throws while reading the body. */
export async function errorFromResponse(
  res: Response,
  path: string,
): Promise<ApiRequestError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON (proxy error page, empty body): keep status only.
  }
  const detail =
    body && typeof body === "object" && "detail" in body
      ? (body as { detail: unknown }).detail
      : null;
  const rawCode =
    body && typeof body === "object" && "code" in body
      ? (body as { code: unknown }).code
      : null;
  const code =
    res.status === 422
      ? "validation"
      : KNOWN_CODES.find((c) => c === rawCode) ?? null;
  return new ApiRequestError(
    res.status,
    code,
    detail,
    `API ${res.status} on ${path}${code ? ` (${code})` : ""}`,
  );
}

/** Wraps a fetch rejection (network down, timeout, abort) in an `ApiRequestError`. */
export function errorFromThrown(err: unknown, path: string): ApiRequestError {
  const name = err instanceof Error ? err.name : "";
  if (name === "AbortError") {
    return new ApiRequestError(0, null, "aborted", `API request aborted: ${path}`);
  }
  if (name === "TimeoutError") {
    return new ApiRequestError(0, null, "timeout", `API request timed out: ${path}`);
  }
  return new ApiRequestError(0, null, "network", `API request failed: ${path}`);
}
