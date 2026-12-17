export { GET } from "../../route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Unique hourly paths so Vercel registers 24 daily Hobby crons (Hobby has no sub-daily schedules). */
