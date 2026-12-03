import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cookieDomainForHost,
  hostFromHeaders,
  secureCookiesEnabled,
  siteForHost,
  siteKeyForHost,
} from "@/lib/domains";
import { authCookies, resolveAuthRedirect } from "@/lib/authHost";

describe("lib/domains", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("maps dashboard and apex hosts to their site", () => {
    expect(siteForHost("dashboard.refocus.co.in")?.key).toBe("in");
    expect(siteForHost("refocus.co.in")?.key).toBe("in");
    expect(siteForHost("dashboard.joinrefocus.com")?.key).toBe("us");
    expect(siteForHost("DASHBOARD.JOINREFOCUS.COM:443")?.key).toBe("us");
  });

  it("does not match look-alike or unknown hosts", () => {
    expect(siteForHost("evilrefocus.co.in")).toBeNull();
    expect(siteForHost("joinrefocus.com.evil.io")).toBeNull();
    expect(siteForHost("refocus-abc.vercel.app")).toBeNull();
    expect(siteForHost("localhost:3001")).toBeNull();
    expect(siteForHost(null)).toBeNull();
    expect(siteKeyForHost("localhost")).toBe("in");
  });

  it("scopes cookies to the request's own apex", () => {
    expect(cookieDomainForHost("dashboard.refocus.co.in")).toBe(".refocus.co.in");
    expect(cookieDomainForHost("dashboard.joinrefocus.com")).toBe(".joinrefocus.com");
    expect(cookieDomainForHost("localhost:3001")).toBeUndefined();
  });

  it("reads x-forwarded-host before host, from Headers or a plain record", () => {
    const h = new Headers({ host: "internal", "x-forwarded-host": "dashboard.joinrefocus.com" });
    expect(hostFromHeaders(h)).toBe("dashboard.joinrefocus.com");
    expect(hostFromHeaders({ host: "dashboard.refocus.co.in" })).toBe("dashboard.refocus.co.in");
    expect(hostFromHeaders(null)).toBeNull();
  });

  it("matches next-auth getToken's secure-cookie rule", () => {
    vi.stubEnv("NEXTAUTH_URL", "");
    vi.stubEnv("VERCEL", "1");
    expect(secureCookiesEnabled()).toBe(true);
    vi.stubEnv("VERCEL", "");
    expect(secureCookiesEnabled()).toBe(false);
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    vi.stubEnv("VERCEL", "1");
    expect(secureCookiesEnabled()).toBe(false);
  });
});

describe("auth cookies per host", () => {
  it("sets Domain on session + callback cookies but never on the __Host- CSRF cookie", () => {
    const cookies = authCookies(".joinrefocus.com")!;
    expect(cookies.sessionToken?.options.domain).toBe(".joinrefocus.com");
    expect(cookies.callbackUrl?.options.domain).toBe(".joinrefocus.com");
    expect(cookies.csrfToken?.options.domain).toBeUndefined();
  });

  it("is host-only when no domain is given", () => {
    const cookies = authCookies(undefined)!;
    expect(cookies.sessionToken?.options).not.toHaveProperty("domain");
  });
});

describe("resolveAuthRedirect", () => {
  const us = "https://dashboard.joinrefocus.com";

  it("resolves relative paths against the current host", () => {
    expect(resolveAuthRedirect("/", us)).toBe(`${us}/`);
    expect(resolveAuthRedirect("/dashboard?tab=x", us)).toBe(`${us}/dashboard?tab=x`);
  });

  it("allows our own dashboard and marketing origins", () => {
    expect(resolveAuthRedirect("https://joinrefocus.com/pricing", us)).toBe(
      "https://joinrefocus.com/pricing",
    );
    expect(resolveAuthRedirect("https://dashboard.refocus.co.in/sessions", us)).toBe(
      "https://dashboard.refocus.co.in/sessions",
    );
  });

  it("rejects foreign and protocol-relative targets", () => {
    expect(resolveAuthRedirect("https://evil.example/x", us)).toBe(us);
    expect(resolveAuthRedirect("//evil.example/x", us)).toBe(us);
    expect(resolveAuthRedirect("javascript:alert(1)", us)).toBe(us);
  });
});

describe("getAppUrlForSite", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("swaps to the US dashboard only when the base is the production .co.in dashboard", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.refocus.co.in");
    const { getAppUrlForSite } = await import("@/lib/site");
    expect(getAppUrlForSite("us")).toBe("https://dashboard.joinrefocus.com");
    expect(getAppUrlForSite("in")).toBe("https://dashboard.refocus.co.in");
    expect(getAppUrlForSite(null)).toBe("https://dashboard.refocus.co.in");
  });

  it("keeps local/preview origins untouched", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3001");
    const { getAppUrlForSite } = await import("@/lib/site");
    expect(getAppUrlForSite("us")).toBe("http://localhost:3001");
  });
});
