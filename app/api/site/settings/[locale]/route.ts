import { requireSiteKey } from "@/lib/site/auth";
import { deployAfterWrite } from "@/lib/site/deploy";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { expectedVersion, json, parseLocale, readJson, writeFlags } from "@/lib/site/http";
import { contentOf, getSettings, mergePatch, serialize, siteDb, writeSettings } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ locale: string }> };

/**
 * Site-wide settings for one language: blog categories, footer columns,
 * simple footer, navigation, default CTA, organization, blog UI strings.
 * GET, PUT (replace) or PATCH (change some keys). Every change rebuilds the site.
 */
async function handle(req: Request, { params }: Ctx) {
  const auth = await requireSiteKey(req, req.method === "GET" ? "read" : "publish");
  if (!auth.ok) return auth.response;
  try {
    const locale = parseLocale((await params).locale);
    const db = await siteDb();
    const current = await getSettings(db, locale);
    if (req.method === "GET") {
      if (!current) throw new SiteError(404, `No settings for ${locale} yet`);
      return json({ settings: serialize("settings", current) }, 200, current.version);
    }
    if (req.method !== "PUT" && req.method !== "PATCH") return json({ error: "Method not allowed" }, 405);
    const raw = await readJson(req);
    const { version: _v, id: _id, locale: _l, ...body } = raw;
    const next = req.method === "PATCH" && current ? mergePatch(contentOf(current), body) : body;
    delete (next as Record<string, unknown>).locale;
    const flags = writeFlags(req);
    const result = await writeSettings(db, locale, next, auth.caller, expectedVersion(req, raw), { dryRun: flags.dryRun });
    return json(
      {
        ok: true,
        settings: serialize("settings", result.doc),
        ...(result.dryRun ? { dryRun: true } : { deploy: await deployAfterWrite(flags.deploy) }),
      },
      200,
      result.dryRun ? undefined : result.doc.version,
    );
  } catch (err) {
    return errorResponse(err);
  }
}
export { handle as GET, handle as PUT, handle as PATCH };
