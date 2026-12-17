import { NextResponse } from "next/server";
import { SITE_LOCALES, type SiteLocale } from "./constants";
import { SiteError } from "./errors";
import type { ExpectedVersion } from "./store";

/** Read a JSON object body; anything else is a 400. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SiteError(400, "Body must be valid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new SiteError(400, "Body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

const truthy = (v: string | null) => v !== null && ["1", "true", "yes", ""].includes(v.toLowerCase());

export type WriteFlags = { dryRun: boolean; deploy: boolean; force: boolean };

export function writeFlags(req: Request): WriteFlags {
  const q = new URL(req.url).searchParams;
  return {
    dryRun: truthy(q.get("dryRun")),
    deploy: q.get("deploy") === null ? true : truthy(q.get("deploy")),
    force: truthy(q.get("force")),
  };
}

/**
 * The version the caller is editing: If-Match header, ?version=N, or
 * "version" in the body. ?force=true skips the check.
 */
export function expectedVersion(req: Request, body?: Record<string, unknown>): ExpectedVersion | null {
  const flags = writeFlags(req);
  if (flags.force) return "force";
  const header = req.headers.get("if-match");
  const fromHeader = header ? Number(header.replace(/^W\//, "").replace(/"/g, "").trim()) : NaN;
  if (Number.isInteger(fromHeader)) return fromHeader;
  const q = new URL(req.url).searchParams.get("version");
  if (q !== null && Number.isInteger(Number(q))) return Number(q);
  if (body && Number.isInteger(body.version)) return body.version as number;
  return null;
}

export function parseLocale(value: string | null | undefined): SiteLocale {
  if (value && (SITE_LOCALES as readonly string[]).includes(value)) return value as SiteLocale;
  throw new SiteError(400, `locale must be one of: ${SITE_LOCALES.join(", ")}`);
}

export function optionalLocale(value: string | null): SiteLocale | undefined {
  return value ? parseLocale(value) : undefined;
}

/** Page key: ?path=/features (defaults to "/"). */
export function pagePathParam(req: Request): string {
  const raw = new URL(req.url).searchParams.get("path");
  if (raw === null) throw new SiteError(400, 'Pass the page as ?path=/features (use ?path=/ for the homepage)');
  return raw.trim() || "/";
}

export function json(data: unknown, status = 200, version?: number): NextResponse {
  const res = NextResponse.json(data, { status });
  if (version !== undefined) res.headers.set("ETag", `"${version}"`);
  return res;
}
