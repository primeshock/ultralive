import { NextResponse } from "next/server";

const STATIC_OR_KNOWN_PREFIXES = [
  "/admin",
  "/channel/",
  "/login",
  "/register",
  "/dashboard",
  "/studio",
  "/monitor",
  "/_next/",
  "/api/",
];

let cachedAdminPath = { value: "admin", expiresAt: 0 };

async function getAdminPath(request) {
  const now = Date.now();
  if (now < cachedAdminPath.expiresAt) return cachedAdminPath.value;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 800);
  const configuredApiUrl = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:5050";
  try {
    let response = await fetch(`${configuredApiUrl}/api/site`, { cache: "no-store", signal: controller.signal }).catch(() => null);
    if (!response || !response.ok) {
      const sameOriginUrl = new URL("/api/site", request.url);
      response = await fetch(sameOriginUrl, { cache: "no-store", signal: controller.signal }).catch(() => null);
    }
    if (response?.ok) {
      const settings = await response.json();
      const adminPath = String(settings?.adminPath || "admin").replace(/^\/+|\/+$/g, "") || "admin";
      cachedAdminPath = { value: adminPath, expiresAt: now + 30_000 };
      return adminPath;
    }
  } catch {
    // Keep normal routing available when the API is temporarily unavailable.
  } finally {
    clearTimeout(timeout);
  }
  return cachedAdminPath.value;
}

export async function middleware(request) {
  const pathname = request.nextUrl.pathname;
  // Never block normal routes or static assets with a network fetch.
  if (
    pathname === "/" ||
    pathname.includes(".") ||
    STATIC_OR_KNOWN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))
  ) {
    return NextResponse.next();
  }

  // Only single-segment custom paths (e.g. /secret-panel) can match a custom adminPath.
  if (pathname.slice(1).includes("/")) {
    return NextResponse.next();
  }

  const adminPath = await getAdminPath(request);
  if (adminPath !== "admin" && pathname === `/${adminPath}`) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/admin";
    return NextResponse.rewrite(destination);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
