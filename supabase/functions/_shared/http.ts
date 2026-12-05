export const MAX_REQUEST_BYTES = 8_192;

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'app://renderer',
  'app://-',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly publicMessage: string;

  constructor(status: number, code: string, publicMessage: string) {
    super(publicMessage);
    this.status = status;
    this.code = code;
    this.publicMessage = publicMessage;
  }
}

export function resolveAllowedOrigin(originHeader: string | null, extraOriginsCsv?: string): string | null {
  if (!originHeader) {
    return null;
  }
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  if (extraOriginsCsv) {
    for (const item of extraOriginsCsv.split(',')) {
      const trimmed = item.trim();
      if (trimmed) {
        allowed.add(trimmed);
      }
    }
  }
  if (allowed.has(originHeader)) {
    return originHeader;
  }
  // Allow local Vite dev server on any ephemeral port (e.g. 5173, 5174, 5175)
  if (/^http:\/\/(?:localhost|127\.0\.0\.1):\d{4,5}$/.test(originHeader)) {
    return originHeader;
  }
  return null;
}

export function buildSecurityHeaders(originHeader: string | null, requestId: string, extraOriginsCsv?: string): Headers {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Request-Id': requestId,
    Vary: 'Origin',
  });

  const matchedOrigin = resolveAllowedOrigin(originHeader, extraOriginsCsv);
  if (matchedOrigin) {
    headers.set('Access-Control-Allow-Origin', matchedOrigin);
    headers.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  return headers;
}

export async function enforcePostJsonAndReadBody(
  req: Request,
  extraOriginsCsv?: string,
): Promise<unknown> {
  const origin = req.headers.get('Origin');
  if (origin !== null && resolveAllowedOrigin(origin, extraOriginsCsv) === null) {
    throw new ApiError(403, 'FORBIDDEN_ORIGIN', 'Request origin is not permitted');
  }

  if (req.method !== 'POST') {
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Only POST requests are permitted');
  }

  const contentType = req.headers.get('Content-Type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
  }

  const contentLength = req.headers.get('Content-Length');
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > MAX_REQUEST_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds maximum permitted size');
  }

  const rawText = await req.text();
  if (new TextEncoder().encode(rawText).byteLength > MAX_REQUEST_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds maximum permitted size');
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new ApiError(400, 'MALFORMED_JSON', 'Malformed JSON payload');
  }
}

export function jsonSuccess(
  data: unknown,
  status: number,
  originHeader: string | null,
  requestId: string,
  extraOriginsCsv?: string,
): Response {
  return new Response(JSON.stringify({ data, requestId }), {
    status,
    headers: buildSecurityHeaders(originHeader, requestId, extraOriginsCsv),
  });
}

export function jsonError(
  err: unknown,
  originHeader: string | null,
  requestId: string,
  extraOriginsCsv?: string,
): Response {
  const headers = buildSecurityHeaders(originHeader, requestId, extraOriginsCsv);
  if (err instanceof ApiError) {
    return new Response(
      JSON.stringify({
        error: {
          code: err.code,
          message: err.publicMessage,
          requestId,
        },
      }),
      { status: err.status, headers },
    );
  }

  // Never leak raw database or runtime stack traces to clients
  console.error(`[edge-error][${requestId}]`, err);
  return new Response(
    JSON.stringify({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred',
        requestId,
      },
    }),
    { status: 500, headers },
  );
}
