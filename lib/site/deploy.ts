import { triggerBlogDeploy } from "@/lib/blogPosts";

/**
 * Rebuild refocus.co.in after a content change. The deploy workflow cancels
 * an in-progress run when a new one starts, so a burst of edits ends in one
 * build containing all of them.
 */
export async function triggerSiteDeploy(): Promise<{ ok: boolean; error?: string }> {
  return triggerBlogDeploy();
}

export type DeployInfo = { status: "rebuilding" | "saved" | "not-deployed"; message: string; error?: string };

/** Trigger a rebuild unless the caller asked to batch (`?deploy=false`). */
export async function deployAfterWrite(deploy: boolean): Promise<DeployInfo> {
  if (!deploy) {
    return { status: "not-deployed", message: "Saved. Not rebuilt (deploy=false); call POST /api/site/rebuild when you're done." };
  }
  const res = await triggerSiteDeploy();
  if (!res.ok) {
    console.error("[site-api] deploy trigger failed:", res.error);
    return {
      status: "saved",
      message: "Saved, but the site rebuild couldn't be started. It goes live on the next rebuild.",
      error: res.error,
    };
  }
  return { status: "rebuilding", message: "Saved. The site is rebuilding; changes are live in about 2–3 minutes." };
}

/** Latest runs of the marketing deploy workflow. */
export async function getBuildStatus(): Promise<
  { ok: true; runs: { id: number; status: string; conclusion: string | null; createdAt: string; url: string; event: string }[] } | { ok: false; error: string }
> {
  const token = process.env.BLOG_DEPLOY_GITHUB_TOKEN?.trim();
  const repo = process.env.BLOG_DEPLOY_REPO?.trim() || "PriyanshuShekhar10/refocus";
  if (!token) return { ok: false, error: "BLOG_DEPLOY_GITHUB_TOKEN not set" };
  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/deploy-marketing.yml/runs?per_page=5`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    },
  );
  if (!res.ok) return { ok: false, error: `GitHub returned ${res.status}` };
  const data = (await res.json()) as {
    workflow_runs: { id: number; status: string; conclusion: string | null; created_at: string; html_url: string; event: string }[];
  };
  return {
    ok: true,
    runs: data.workflow_runs.map((r) => ({
      id: r.id,
      status: r.status,
      conclusion: r.conclusion,
      createdAt: r.created_at,
      url: r.html_url,
      event: r.event,
    })),
  };
}
