import { describe, it, expect } from "vitest";
import { internalPath, planRedirect } from "@/lib/site/redirects";
import { resolveUrlPath } from "@/lib/site/live";
import { postUrlPath, pageUrlPath, normalizePath } from "@/lib/site/urls";

describe("redirect planning", () => {
  it("treats site URLs as internal and others as external", () => {
    expect(internalPath("/a/")).toBe("/a");
    expect(internalPath("https://refocus.co.in/b?x=1")).toBe("/b");
    expect(internalPath("https://example.com/b")).toBeNull();
  });

  it("collapses chains to the final target", () => {
    const plan = planRedirect({ from: "/a", to: "/b" }, [{ from: "/b", to: "/c" }, { from: "/c", to: "/d" }]);
    expect(plan).toEqual({ from: "/a", to: "/d", collapsed: true });
  });

  it("refuses loops and self-redirects", () => {
    expect(() => planRedirect({ from: "/a", to: "/b" }, [{ from: "/b", to: "/a" }])).toThrow(/loop/i);
    expect(() => planRedirect({ from: "/a", to: "/a/" }, [])).toThrow();
  });

  it("replacing an existing redirect for the same path ignores the old one", () => {
    const plan = planRedirect({ from: "/a", to: "/c" }, [{ from: "/a", to: "/b" }]);
    expect(plan.to).toBe("/c");
  });
});

describe("urls", () => {
  it("builds post and page URLs per language", () => {
    expect(postUrlPath("en", "x")).toBe("/blog/x");
    expect(postUrlPath("de", "x")).toBe("/de/blog/x");
    expect(pageUrlPath("en", "/")).toBe("/");
    expect(pageUrlPath("id", "/")).toBe("/id");
    expect(pageUrlPath("id", "/pricing")).toBe("/id/pricing");
    expect(normalizePath("/a/")).toBe("/a");
  });

  it("maps a URL back to the post, page or generated listing", () => {
    expect(resolveUrlPath("/blog/x")).toEqual({ kind: "post", locale: "en", key: "x" });
    expect(resolveUrlPath("/vi/blog/x")).toEqual({ kind: "post", locale: "vi", key: "x" });
    expect(resolveUrlPath("/blog")).toEqual({ kind: "generated" });
    expect(resolveUrlPath("/blog/3")).toEqual({ kind: "generated" });
    expect(resolveUrlPath("/blog/category/adhd")).toEqual({ kind: "generated" });
    expect(resolveUrlPath("/id")).toEqual({ kind: "page", locale: "id", key: "/" });
    expect(resolveUrlPath("/pricing")).toEqual({ kind: "page", locale: "en", key: "/pricing" });
  });
});
