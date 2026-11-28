import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createAblyToken, createAblyTokenRequest } from "@/lib/ably-server";
import { getDb } from "@/lib/mongodb";
import { buildAblyCapability } from "@/lib/ablyCapability";

// GET /api/ably/token               → TokenRequest (mobile app contract)
// GET /api/ably/token?format=token  → TokenDetails (web; reusable for its TTL)
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as { id?: string } | undefined;
  const userId = user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const capability = JSON.stringify(await buildAblyCapability(await getDb(), userId));
    const params = { clientId: userId, capability };
    const wantsToken = req.nextUrl.searchParams.get("format") === "token";
    const body = wantsToken
      ? await createAblyToken(params)
      : await createAblyTokenRequest(params);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Ably] Failed to create token:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
