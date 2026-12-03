import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { authOptionsForHost } from "@/lib/auth";
import { hostFromHeaders } from "@/lib/domains";

// Built per request so cookies and redirects follow the host the user is on
// (dashboard.refocus.co.in or dashboard.joinrefocus.com).
type RouteContext = { params: Promise<{ nextauth: string[] }> };

function handler(req: NextRequest, ctx: RouteContext) {
  return NextAuth(req, ctx, authOptionsForHost(hostFromHeaders(req.headers)));
}

export { handler as GET, handler as POST };
