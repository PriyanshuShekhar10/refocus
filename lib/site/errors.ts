import { NextResponse } from "next/server";
import { BlockError } from "./blocks";

export class SiteError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Convert a thrown error into the API's JSON error shape. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof SiteError) {
    return NextResponse.json(
      { error: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
      { status: err.status },
    );
  }
  if (err instanceof BlockError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[site-api] unexpected error:", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
