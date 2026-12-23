const ALLOWED_ORIGIN_PREFIX = "chrome-extension://";

export function corsHeaders(origin: string | null): HeadersInit {
  const allowOrigin = origin && origin.startsWith(ALLOWED_ORIGIN_PREFIX) ? origin : "";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}
