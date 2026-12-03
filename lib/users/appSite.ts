import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { hostFromHeaders, siteForHost } from "@/lib/domains";

type RequestWithHeaders = {
  headers?: Parameters<typeof hostFromHeaders>[0];
} | null | undefined;

/**
 * Remember which site (refocus.co.in / joinrefocus.com) the user signed in on,
 * so background emails (reminders, matches, cancellations) link to the
 * dashboard host they actually use. Unknown hosts (localhost, previews) leave
 * the stored value alone. Best-effort: never throws.
 */
export async function recordUserAppSite(
  userId: string,
  req: RequestWithHeaders,
): Promise<void> {
  const site = siteForHost(hostFromHeaders(req?.headers));
  if (!site || !ObjectId.isValid(userId)) return;
  try {
    const db = await getDb();
    await db
      .collection("users")
      .updateOne(
        { _id: new ObjectId(userId), appSite: { $ne: site.key } },
        { $set: { appSite: site.key } },
      );
  } catch (err) {
    console.error("[auth] recording appSite failed:", err);
  }
}
