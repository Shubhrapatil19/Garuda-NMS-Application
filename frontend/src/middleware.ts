import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/terms",
  "/privacy",
];

const VALID_APP_PREFIXES = [
  "/dashboard",
  "/alert-engine",
  "/device-onboarding",
  "/sites-insights",
  "/performance-view",
  "/summary-view",
  "/settings",
  "/users",
  "/audit-logs",
];

function isValidAppRoute(path: string): boolean {
  if (!path || typeof path !== "string") return false;
  const cleanPath = path.split("?")[0].split("#")[0];
  return VALID_APP_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Skip static assets, internal next assets, and API routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/static") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.startsWith("/api") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // Seamless Swagger docs redirection
  if (pathname === "/docs" || pathname === "/swagger" || pathname === "/api-docs") {
    return NextResponse.redirect("https://garuda-nms.duckdns.org/swagger-ui/index.html#/");
  }

  const isPublicPath =
    pathname === "/" ||
    PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  const authToken = request.cookies.get("garuda_auth_token")?.value;
  const isAuthenticated = Boolean(authToken);

  // 2. Unauthenticated user accessing protected or unknown paths
  if (!isAuthenticated && !isPublicPath) {
    // Only redirect to login if attempting to access an actual valid application route
    if (!isValidAppRoute(pathname)) {
      return NextResponse.next();
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 3. Authenticated user accessing login, root, or signup page: restore intended or last route
  if (isAuthenticated && (pathname === "/login" || pathname === "/" || pathname === "/signup")) {
    const callbackUrl = request.nextUrl.searchParams.get("callbackUrl");
    const lastRoute = request.cookies.get("garuda_last_route")?.value;

    let target = "/dashboard";
    if (callbackUrl && isValidAppRoute(callbackUrl)) {
      target = callbackUrl;
    } else if (
      lastRoute &&
      isValidAppRoute(decodeURIComponent(lastRoute))
    ) {
      target = decodeURIComponent(lastRoute);
    }

    return NextResponse.redirect(new URL(target, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
