import { z } from "zod";
import { requireSiteKey } from "@/lib/site/auth";
import { API_SCOPES, PAGE_TEMPLATES, POST_STATUSES, SITE_LOCALES } from "@/lib/site/constants";
import { errorResponse } from "@/lib/site/errors";
import { json } from "@/lib/site/http";
import {
  AUTO_JSON_LD,
  BLOCK_TYPES,
  Block,
  Button,
  Img,
  PageCreate,
  PostCreate,
  RedirectFields,
  Seo,
  SiteSettings,
} from "@/lib/site/schema";
import { SITE_API_ENDPOINTS } from "@/lib/site/endpoints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const toSchema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" });

/** Every option the API accepts, as JSON Schema, plus the endpoint list. */
export async function GET(req: Request) {
  const auth = await requireSiteKey(req, "read");
  if (!auth.ok) return auth.response;
  try {
    return json({
      locales: SITE_LOCALES,
      templates: PAGE_TEMPLATES,
      postStatuses: POST_STATUSES,
      blockTypes: BLOCK_TYPES,
      autoJsonLd: AUTO_JSON_LD,
      scopes: API_SCOPES,
      endpoints: SITE_API_ENDPOINTS,
      schemas: {
        post: toSchema(PostCreate),
        page: toSchema(PageCreate),
        block: toSchema(Block),
        seo: toSchema(Seo),
        image: toSchema(Img),
        button: toSchema(Button),
        settings: toSchema(SiteSettings),
        redirect: toSchema(RedirectFields),
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
