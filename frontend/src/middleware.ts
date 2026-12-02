import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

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

  // 2. Seamless Swagger docs redirection
  if (pathname === "/docs" || pathname === "/swagger" || pathname === "/api-docs") {
    return NextResponse.redirect("https://garuda-nms.duckdns.org/swagger-ui/index.html#/");
  }

  // Note: Auth sessions and last-visited routes are stored strictly per-tab in sessionStorage
  // (enforced client-side in AppShell and LoginPage) so multiple browser tabs never interfere.
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
