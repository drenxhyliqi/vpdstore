import type { ApiErrorCode } from "./types";

/** Every code in the contract v1.7 error table. Anything else in a body is treated as unknown. */
const KNOWN_CODES: readonly ApiErrorCode[] = [
  "not_found",
  "out_of_stock",
  "price_changed",
  "rate_limited",
  "invalid_status_transition",
  "unauthorized",
  "forbidden",
  "method_not_allowed",
  "idempotency_conflict",
  "bad_request",
  "internal_error",
];

/** The error body's `extra`, in camelCase. Only fields with the expected type are kept. */
export type ApiRequestErrorExtra = {
  /** `out_of_stock` / `price_changed`: the products that caused the error. */
  productIds?: number[];
  /** `invalid_status_transition`. */
  from?: string;
  to?: string;
};

/**
 * A failed API call. `status` is the HTTP status (0 = network error, timeout or abort), `code` the
 * contract's error code when the body had one, `detail` the API's message: for contract errors an
 * Albanian string that is safe to show the customer; for 422 FastAPI's validation list; for status
 * 0 a short internal reason ("network", "timeout", "aborted"). `extra` is set only when the body
 * carried one.
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | "validation" | null;
  readonly detail: unknown;
  readonly extra: ApiRequestErrorExtra | null;

  constructor(
    status: number,
    code: ApiErrorCode | "validation" | null,
    detail: unknown,
    message: string,
    extra: ApiRequestErrorExtra | null = null,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.extra = extra;
  }

  /** True when the request was cancelled by the caller's AbortSignal (not a real failure). */
  get aborted(): boolean {
    return this.status === 0 && this.code === null && this.detail === "aborted";
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function readExtra(raw: unknown): ApiRequestErrorExtra | null {
  if (!isRecord(raw)) return null;
  const extra: ApiRequestErrorExtra = {};
  if (Array.isArray(raw.product_ids)) {
    extra.productIds = raw.product_ids.filter(
      (id): id is number => Number.isSafeInteger(id),
    );
  }
  if (typeof raw.from === "string") extra.from = raw.from;
  if (typeof raw.to === "string") extra.to = raw.to;
  return Object.keys(extra).length > 0 ? extra : null;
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
    // Not JSON (proxy error page, empty body, connection cut mid-body): keep status only.
  }
  const record = isRecord(body) ? body : null;
  const detail = record && "detail" in record ? record.detail : null;
  const rawCode = record?.code ?? null;
  const code =
    res.status === 422
      ? "validation"
      : KNOWN_CODES.find((c) => c === rawCode) ?? null;
  return new ApiRequestError(
    res.status,
    code,
    detail,
    `API ${res.status} on ${path}${code ? ` (${code})` : ""}`,
    readExtra(record?.extra),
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
