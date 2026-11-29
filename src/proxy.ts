import { NextRequest, NextResponse } from "next/server";
import { serverSession } from "./api/auth-server";
import { ApiError } from "./api/client";
import { accessFor, authDecisionHeader } from "./components/auth/route-access";
import { useAuthMocks } from "./config/auth";

export async function protectRequest(request: NextRequest, mocked: boolean, check = serverSession) {
  const headers = new Headers(request.headers);
  headers.delete(authDecisionHeader);
  if (!mocked) {
    try {
      const area = request.nextUrl.pathname === "/me" ? "account" : "admin";
      const { user } = await check(request.headers.get("cookie") ?? "");
      const decision = accessFor(area, user.role);
      if (decision !== "allow") return NextResponse.redirect(new URL(decision, request.url));
      headers.set(authDecisionHeader, "allow");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        return NextResponse.redirect(new URL("/login", request.url));
      }
    }
  }
  return NextResponse.next({ request: { headers } });
}

export function proxy(request: NextRequest) {
  return protectRequest(request, useAuthMocks);
}

export const config = { matcher: ["/me", "/admin/:path*"] };
