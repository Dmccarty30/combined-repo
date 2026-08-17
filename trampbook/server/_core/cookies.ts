import type { CookieOptions, Request } from "express";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isIpAddress(host: string) {
  // Basic IPv4 check and IPv6 presence detection.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return host.includes(":");
}

function isSecureRequest(req: Request) {
  if (req.protocol === "https") return true;

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;

  const protoList = Array.isArray(forwardedProto)
    ? forwardedProto
    : forwardedProto.split(",");

  return protoList.some(proto => proto.trim().toLowerCase() === "https");
}

export function getSessionCookieOptions(
  req: Request
): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
  const hostname = req.hostname || (req.headers.host?.split(":")[0] ?? "");
  const secure = isSecureRequest(req);

  // For our own domain (same-origin), use "lax" which works reliably with browsers
  // Only use "none" for cross-origin scenarios (bookmarklet, etc.)
  const isOwnDomain = hostname === "ibewtrampguide.com" || hostname === "www.ibewtrampguide.com";
  const isLocal = LOCAL_HOSTS.has(hostname) || isIpAddress(hostname);

  return {
    httpOnly: true,
    path: "/",
    sameSite: isOwnDomain || isLocal ? "lax" : "none",
    secure,
    ...(isOwnDomain ? { domain: ".ibewtrampguide.com" } : {}),
  };
}
